import { Logger, type OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer, type OnGatewayInit } from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { z } from 'zod';
import type { TrackInfo, TrackingAck } from '@goodskart/shared-types';
import { trackingLocationSchema } from '@goodskart/validation';
import { config } from '../../config/config';
import type { AuthUser } from '../../common/auth';
import { TrackingService } from './tracking.service';

const room = (bookingId: string) => `booking:${bookingId}`;
const joinSchema = z.object({ bookingId: z.string().uuid() });

interface SocketUser extends AuthUser {
  exp?: number;
}

function fail(e: unknown): TrackingAck {
  const r = (e as { getResponse?: () => unknown }).getResponse?.();
  const body = typeof r === 'object' && r ? (r as { message?: string; code?: string }) : {};
  if (e instanceof z.ZodError) return { ok: false, code: 'VALIDATION_ERROR', message: e.issues[0]?.message ?? 'Invalid data' };
  return { ok: false, code: body.code ?? 'ERROR', message: body.message ?? (e as Error).message ?? 'Something went wrong' };
}

/**
 * Live tracking over Socket.IO, namespace /tracking (path /socket.io).
 * Connect with `auth: { token: <access token> }`. Events:
 *  - client → `track:join` { bookingId } (supplier or driver of that booking) → ack { ok, track }
 *  - client → `track:leave` { bookingId }
 *  - driver → `driver:location` { bookingId, lat, lng, accuracyM?, heading?, speedKmph?, at? } → ack
 *  - server → `track:update` TrackInfo, `track:ended` TrackInfo (then the room is closed)
 */
@WebSocketGateway({ namespace: '/tracking', cors: { origin: config.isProd ? config.corsOrigins : true, credentials: true } })
export class TrackingGateway implements OnGatewayInit, OnModuleInit {
  private readonly log = new Logger('TrackingGateway');
  @WebSocketServer() server!: Namespace;

  constructor(
    private readonly jwt: JwtService,
    private readonly tracking: TrackingService,
  ) {}

  onModuleInit() {
    this.tracking.setBroadcaster({
      update: (id, info) => this.server?.to(room(id)).emit('track:update', info),
      ended: (id, info) => {
        if (!this.server) return;
        this.server.to(room(id)).emit('track:ended', info);
        this.server.in(room(id)).socketsLeave(room(id));
      },
    });
  }

  /** Rejects the connection (connect_error "TOKEN_EXPIRED") unless the handshake carries a valid access token. */
  afterInit(server: Namespace) {
    server.use((socket, next) => {
      const header = socket.handshake.headers.authorization;
      const token = (socket.handshake.auth as { token?: string } | undefined)?.token ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
      try {
        if (!token) throw new Error('missing');
        socket.data.user = this.jwt.verify<SocketUser>(token, { secret: config.jwt.accessSecret });
        next();
      } catch {
        next(Object.assign(new Error('TOKEN_EXPIRED'), { data: { code: 'TOKEN_EXPIRED', message: 'Please sign in again' } }));
      }
    });
  }

  /** The access token expires while the socket stays open: re-check on every message. */
  private user(socket: Socket): SocketUser {
    const u = socket.data.user as SocketUser | undefined;
    if (!u || (u.exp && u.exp * 1000 < Date.now())) {
      socket.emit('auth:error', { code: 'TOKEN_EXPIRED', message: 'Please sign in again' });
      setTimeout(() => socket.disconnect(true), 10);
      throw Object.assign(new Error('Your session has expired'), { getResponse: () => ({ code: 'TOKEN_EXPIRED', message: 'Your session has expired' }) });
    }
    return u;
  }

  @SubscribeMessage('track:join')
  async join(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<TrackingAck> {
    try {
      const u = this.user(socket);
      const { bookingId } = joinSchema.parse(body);
      const { row } = await this.tracking.forParty(u.sub, bookingId);
      const track: TrackInfo = await this.tracking.info(row);
      // Parties join before the trip starts too, so the screen updates the moment the driver taps Start Trip.
      // Finished or cancelled trips can still be opened, but there is nothing left to follow.
      const finished = row.tripStage === 'COMPLETED' || row.status === 'CANCELLED' || row.status === 'DELIVERED';
      if (!finished) await socket.join(room(bookingId));
      return { ok: true, track };
    } catch (e) {
      return fail(e);
    }
  }

  @SubscribeMessage('track:leave')
  async leave(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<TrackingAck> {
    const p = joinSchema.safeParse(body);
    if (p.success) await socket.leave(room(p.data.bookingId));
    return { ok: true };
  }

  @SubscribeMessage('driver:location')
  async location(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<TrackingAck> {
    try {
      const u = this.user(socket);
      const { bookingId, ...fix } = trackingLocationSchema.parse(body);
      const r = await this.tracking.recordLocation(u.sub, bookingId, fix);
      if ('stale' in r) return { ok: true };
      return { ok: true, track: r.info };
    } catch (e) {
      const f = fail(e);
      if (f.ok === false && f.code === 'ERROR') this.log.warn(`location: ${f.message}`);
      return f;
    }
  }
}
