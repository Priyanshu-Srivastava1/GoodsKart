import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { formatINR, isPaidOnline, upiPayLink, type DriverUpi, type FareMethod, type FarePayment } from '@goodskart/shared-types';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const fareInclude = {
  supplier: { select: { userId: true } },
  driver: { select: { userId: true, upiId: true, user: { select: { name: true } } } },
  payments: { where: { status: { in: ['AUTHORIZED', 'CAPTURED', 'PARTIALLY_REFUNDED'] } }, take: 1, select: { status: true } },
} satisfies Prisma.BookingInclude;
type FareRow = Prisma.BookingGetPayload<{ include: typeof fareInclude }>;

/** The fare is due once the goods are on the way. Before that the customer is not shown where to send money. */
const DUE = ['IN_TRANSIT', 'DELIVERED'] as const;
const isDue = (b: FareRow) => (DUE as readonly string[]).includes(b.status);

/**
 * Fare paid straight to the driver, Ola / Uber style: the customer scans the driver's own UPI QR, or pays cash.
 * No gateway and no fee, so nobody tells GoodsKart that the money arrived: the fare counts as paid when the
 * driver, the only one who can see it arrive, confirms it.
 */
@Injectable()
export class FareService {
  constructor(private readonly prisma: PrismaService) {}

  /** The booking, if the user is its supplier or driver. 404 otherwise (no hint that it exists). */
  private async party(userId: string, bookingId: string): Promise<{ b: FareRow; role: 'SUPPLIER' | 'DRIVER' }> {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: fareInclude });
    if (b?.driver?.userId === userId) return { b, role: 'DRIVER' };
    if (b?.supplier.userId === userId) return { b, role: 'SUPPLIER' };
    throw new NotFoundException('Booking not found');
  }

  private view(b: FareRow, role: 'SUPPLIER' | 'DRIVER'): FarePayment {
    const online = isPaidOnline(b.payments[0]?.status);
    const state: FarePayment['state'] = b.fareReceivedAt
      ? 'RECEIVED'
      : online
        ? 'PAID_ONLINE'
        : b.status === 'CANCELLED' || b.status === 'REQUESTED'
          ? 'NOT_PAYABLE'
          : !isDue(b)
            ? 'NOT_DUE'
            : b.customerPaidAt
              ? 'CUSTOMER_PAID'
              : 'DUE';
    const open = state === 'DUE' || state === 'CUSTOMER_PAID';
    const upiId = b.driver?.upiId ?? null;
    return {
      bookingId: b.id,
      amount: Number(b.farePaise),
      state,
      method: b.fareReceivedMethod ?? b.payMethod,
      driverHasUpi: !!upiId,
      upi:
        upiId && (open || (role === 'DRIVER' && state === 'NOT_DUE'))
          ? { id: upiId, name: b.driver?.user.name ?? null, link: upiPayLink({ upiId, name: b.driver?.user.name, amount: Number(b.farePaise), note: `Apna Vahaan ${b.code}` }) }
          : null,
      receivedAt: b.fareReceivedAt?.toISOString() ?? null,
    };
  }

  async get(userId: string, bookingId: string): Promise<FarePayment> {
    const { b, role } = await this.party(userId, bookingId);
    return this.view(b, role);
  }

  private unavailable(b: FareRow) {
    const paid = !!b.fareReceivedAt || isPaidOnline(b.payments[0]?.status);
    return paid
      ? new ConflictException({ message: 'This fare is already paid', code: 'ALREADY_PAID' })
      : new ConflictException({ message: 'This fare can’t be paid now', code: 'NOT_PAYABLE' });
  }

  /** Customer: UPI or cash. Can be changed until the driver confirms the money. */
  async choose(userId: string, bookingId: string, method: FareMethod): Promise<FarePayment> {
    const { b } = await this.party(userId, bookingId);
    if (b.payments.length) throw this.unavailable(b);
    if (method === 'UPI' && !b.driver?.upiId) throw new ConflictException({ message: 'The driver has not added a UPI ID yet. You can pay cash.', code: 'NO_DRIVER_UPI' });
    const n = await this.prisma.booking.updateMany({
      where: { id: b.id, fareReceivedAt: null, status: { in: ['ACCEPTED', ...DUE] } },
      // "I have paid" was about the earlier choice.
      data: { payMethod: method, ...(b.payMethod === method ? {} : { customerPaidAt: null }) },
    });
    if (n.count !== 1) throw this.unavailable(b);
    return this.get(userId, bookingId);
  }

  /** Customer: "I have paid" by UPI. Asks the driver to check; does not mark the fare as paid. */
  async customerPaid(userId: string, bookingId: string): Promise<FarePayment> {
    const { b } = await this.party(userId, bookingId);
    if (b.payments.length || !isDue(b)) throw this.unavailable(b);
    if (!b.driver?.upiId) throw new ConflictException({ message: 'The driver has not added a UPI ID yet. You can pay cash.', code: 'NO_DRIVER_UPI' });
    const n = await this.prisma.booking.updateMany({ where: { id: b.id, fareReceivedAt: null, customerPaidAt: null }, data: { payMethod: 'UPI', customerPaidAt: new Date() } });
    if (n.count === 1) {
      await this.prisma.notification.create({
        data: { userId: b.driver.userId, type: 'PAYMENT', title: 'Customer says they paid', body: `${formatINR(Number(b.farePaise))} for ${b.code} by UPI. Check your UPI app, then tap "Payment received" on the trip.` },
      });
    }
    return this.get(userId, bookingId);
  }

  /** Driver: the money is in hand (cash) or in their account (UPI). Final. */
  async received(userId: string, bookingId: string, method: FareMethod): Promise<FarePayment> {
    const { b, role } = await this.party(userId, bookingId);
    if (role !== 'DRIVER') throw new ForbiddenException({ message: 'Only the driver can confirm the fare', code: 'DRIVER_ONLY' });
    if (b.payments.length || !isDue(b)) throw this.unavailable(b);
    const n = await this.prisma.booking.updateMany({
      where: { id: b.id, fareReceivedAt: null, status: { in: [...DUE] } },
      data: { fareReceivedAt: new Date(), fareReceivedMethod: method },
    });
    // A second tap finds it already confirmed: just show it.
    if (n.count === 1) {
      await this.prisma.notification.create({
        data: { userId: b.supplier.userId, type: 'PAYMENT', title: 'Driver received your payment', body: `${formatINR(Number(b.farePaise))} for ${b.code}, ${method === 'UPI' ? 'by UPI' : 'in cash'}.` },
      });
    }
    return this.get(userId, bookingId);
  }

  async driverUpi(userId: string): Promise<DriverUpi> {
    const d = await this.prisma.driverProfile.findUnique({ where: { userId }, select: { upiId: true } });
    if (!d) throw new NotFoundException({ message: 'No driver profile yet', code: 'NO_PROFILE' });
    return { upiId: d.upiId };
  }

  async saveDriverUpi(userId: string, upiId: string | null): Promise<DriverUpi> {
    const n = await this.prisma.driverProfile.updateMany({ where: { userId }, data: { upiId } });
    if (n.count !== 1) throw new BadRequestException({ message: 'Finish your driver profile first', code: 'NO_PROFILE' });
    return { upiId };
  }
}
