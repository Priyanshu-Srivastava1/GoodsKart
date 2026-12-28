import type {
  Address,
  AdminOverviewStats,
  AdminUserDetail,
  AppNotification,
  AppRole,
  AuthSession,
  Booking,
  BookingStatus,
  DocumentRecord,
  DocumentType,
  DriverHomeSummary,
  DriverProfile,
  KycStatus,
  Me,
  OtpRequestResponse,
  Paginated,
  PhoneLoginMethod,
  WhatsappLoginResult,
  WhatsappLoginStart,
  SupplierHomeSummary,
  SupplierProfile,
  TokenPair,
  TruckType,
  User,
  Vehicle,
  DriverAvailability,
  DriverEarnings,
  Load,
  LoadForDriver,
  LoadInvite,
  PreferredRoute,
  SupplierLoadDetail,
  TruckSearchResult,
  TrackInfo,
  AdminDocumentReviewRow,
  AdminVehicleReviewRow,
  AdminVerificationLogRow,
  BulkApproveResult,
  DriverLicenceStatus,
  VerificationConfig,
  VerificationSessionStatus,
  VerificationStartResult,
  AdminPaymentEventRow,
  BookingPaymentState,
  CheckoutStart,
  DriverUpi,
  FareMethod,
  FarePayment,
  MapsConfig,
  PlaceResult,
  PlaceSuggestion,
  RoutePlan,
  ReturnLoadsResult,
  PaymentRecord,
  PaymentsConfig,
  PaymentStatus,
  TripAction,
} from '@goodskart/shared-types';
import type {
  BookingLocationInput,
  CheckoutVerifyInput,
  AvailabilityInput,
  LoadMarketQuery,
  MyBookingsQuery,
  PostLoadInput,
  PreferredRouteInput,
  QuoteInput,
  SupplierLoadsQuery,
  TruckSearchQuery,
  PlaceAutocompleteInput,
  RouteRequestInput,
  ReturnLoadsQuery,
  LicenceRecordCheckBody,
  VehicleRecordCheckBody,
} from '@goodskart/validation';
import type { HttpClient } from './http';

export interface ListParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface SupplierProfileBody {
  businessName: string;
  gstin?: string;
  goodsCategory: string;
}

export interface DriverProfileBody {
  licenseNumber: string;
  licenseExpiry?: string;
  baseCity: string;
  baseState: string;
}

export interface VehicleBody {
  registrationNumber: string;
  truckType: TruckType;
  capacityTonnes: number;
  make?: string;
  model?: string;
  manufactureYear?: number;
  isPrimary?: boolean;
}

export interface AddressBody {
  label: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  lat?: number;
  lng?: number;
  isDefault?: boolean;
}

/** A file to upload. On React Native pass { uri, name, type }; on the web pass a Blob/File. */
export type UploadFile = Blob | { uri: string; name: string; type: string };

/** Query params as typed by the zod schemas, but everything optional (the server applies defaults). */
type Q<T> = Partial<{ [K in keyof T]: T[K] | string }>;
const fileForm = (file: UploadFile) => {
  const form = new FormData();
  form.append('file', file as Blob, 'name' in file ? file.name : 'photo.jpg');
  return form;
};

export function createEndpoints(http: HttpClient) {
  return {
    /** e.g. http://localhost:4000/api/v1 (no trailing slash). */
    get baseUrl() {
      return http.baseUrl;
    },
    /** Absolute URL for a signed media path (truck / goods photos) returned by the API. */
    mediaUrl: (path: string | null | undefined) => (path ? `${http.baseUrl}${path}` : null),
    health: () => http.get<{ status: 'ok'; database: 'up'; uptimeSeconds: number }>('/health'),

    auth: {
      requestOtp: (phone: string) => http.post<OtpRequestResponse>('/auth/otp/request', { phone }),
      passwordSignUp: (body: { name: string; phone: string; password: string }) => http.post<AuthSession>('/auth/password/sign-up', body),
      passwordSignIn: (phone: string, password: string) => http.post<AuthSession>('/auth/password/sign-in', { phone, password }),
      /** Drivers and suppliers: opens the account connected to this Google account, or makes a new one. */
      google: (idToken: string) => http.post<AuthSession>('/auth/google', { idToken }),
      /** `newPassword` also resets the password ("forgot password"). */
      firebasePhone: (idToken: string, newPassword?: string) => http.post<AuthSession>('/auth/firebase/phone', { idToken, newPassword }),
      /** Which way a mobile number is proven right now (server setting PHONE_LOGIN). */
      phoneLogin: () => http.get<{ method: PhoneLoginMethod }>('/auth/phone-login'),
      whatsappStart: (phone: string) => http.post<WhatsappLoginStart>('/auth/whatsapp/start', { phone }),
      /** Ask again every few seconds until the message has arrived. */
      whatsappFinish: (secret: string, newPassword?: string) => http.post<WhatsappLoginResult>('/auth/whatsapp/finish', { secret, newPassword }),
      verifyOtp: (phone: string, code: string, newPassword?: string) => http.post<AuthSession>('/auth/otp/verify', { phone, code, newPassword }),
      register: (body: { name: string; phone: string; email?: string }) =>
        http.post<OtpRequestResponse>('/auth/register', { ...body, acceptTerms: true }),
      adminLogin: (email: string, password: string) => http.post<AuthSession>('/auth/admin/login', { email, password }),
      adminGoogle: (idToken: string) => http.post<AuthSession>('/auth/admin/google', { idToken }),
      // Long timeout: giving up after the server has already swapped the token would lose the new one.
      refresh: (refreshToken: string) => http.post<TokenPair>('/auth/refresh', { refreshToken }, 60_000),
      logout: (refreshToken: string) => http.post<void>('/auth/logout', { refreshToken }),
    },

    me: {
      get: () => http.get<Me>('/me'),
      update: (body: { name?: string; email?: string; phone?: string }) => http.patch<Me>('/me', body),
      connectGoogle: (idToken: string) => http.post<Me>('/me/google', { idToken }),
      /** Signs out every other device. `currentPassword` is needed once the account has a password. */
      changePassword: (body: { currentPassword?: string; newPassword: string }) => http.post<void>('/me/password', body),
      /** Grants the role and returns a fresh session whose tokens carry it. */
      selectRole: (role: AppRole) => http.post<AuthSession>('/me/role', { role }),

      supplierProfile: () => http.get<SupplierProfile>('/me/supplier-profile'),
      saveSupplierProfile: (body: SupplierProfileBody) => http.put<SupplierProfile>('/me/supplier-profile', body),
      driverProfile: () => http.get<DriverProfile>('/me/driver-profile'),
      saveDriverProfile: (body: DriverProfileBody) => http.put<DriverProfile>('/me/driver-profile', body),

      vehicles: () => http.get<Vehicle[]>('/me/vehicles'),
      addVehicle: (body: VehicleBody) => http.post<Vehicle>('/me/vehicles', body),
      updateVehicle: (id: string, body: Partial<VehicleBody>) => http.patch<Vehicle>(`/me/vehicles/${id}`, body),
      deleteVehicle: (id: string) => http.delete<void>(`/me/vehicles/${id}`),

      /** Government record check. The body is the driver's consent; secrets stay on the server. */
      verifyVehicle: (id: string, body: VerificationConsentBody) => http.post<VerificationStartResult>(`/me/vehicles/${id}/verify`, body),
      licence: () => http.get<DriverLicenceStatus>('/me/licence'),
      updateLicence: (body: { licenseNumber?: string; licenseExpiry?: string }) => http.patch<DriverLicenceStatus>('/me/licence', body),
      verifyLicence: (body: VerificationConsentBody) => http.post<VerificationStartResult>('/me/licence/verify', body),

      addresses: () => http.get<Address[]>('/me/addresses'),
      addAddress: (body: AddressBody) => http.post<Address>('/me/addresses', body),
      updateAddress: (id: string, body: Partial<AddressBody>) => http.patch<Address>(`/me/addresses/${id}`, body),
      deleteAddress: (id: string) => http.delete<void>(`/me/addresses/${id}`),

      documents: () => http.get<DocumentRecord[]>('/me/documents'),
      uploadDocument: (input: { type: DocumentType; file: UploadFile; number?: string; vehicleId?: string }) => {
        const form = new FormData();
        form.append('type', input.type);
        if (input.number) form.append('number', input.number);
        if (input.vehicleId) form.append('vehicleId', input.vehicleId);
        form.append('file', input.file as Blob, 'name' in input.file ? input.file.name : 'upload');
        return http.postForm<DocumentRecord>('/me/documents', form);
      },
      deleteDocument: (id: string) => http.delete<void>(`/me/documents/${id}`),

      /** Where customers pay the driver. An empty upiId removes it. */
      driverUpi: () => http.get<DriverUpi>('/me/driver/upi'),
      saveDriverUpi: (upiId: string) => http.put<DriverUpi>('/me/driver/upi', { upiId }),

      supplierHome: () => http.get<SupplierHomeSummary>('/me/supplier/home'),
      driverHome: () => http.get<DriverHomeSummary>('/me/driver/home'),
      setOnline: (isOnline: boolean) => http.patch<{ isOnline: boolean }>('/me/driver/status', { isOnline }),
      setVehiclePhoto: (vehicleId: string, file: UploadFile) => http.putForm<Vehicle>(`/me/vehicles/${vehicleId}/photo`, fileForm(file)),

      availability: () => http.get<DriverAvailability>('/me/availability'),
      updateAvailability: (body: Partial<{ [K in keyof AvailabilityInput]: AvailabilityInput[K] | string }>) =>
        http.put<DriverAvailability>('/me/availability', body),
      routes: () => http.get<PreferredRoute[]>('/me/routes'),
      addRoute: (body: PreferredRouteInput) => http.post<PreferredRoute[]>('/me/routes', body),
      removeRoute: (id: string) => http.delete<void>(`/me/routes/${id}`),
      earnings: () => http.get<DriverEarnings>('/me/driver/earnings'),
      /** Share the phone's GPS position (driver). Also sets "current city" to the nearest known city. */
      shareLocation: (lat: number, lng: number) => http.put<DriverAvailability>('/me/availability', { lat, lng }),
      bookings: (q: Q<MyBookingsQuery> = {}) => http.get<Paginated<Booking>>('/me/bookings', { ...q }),
    },

    bookings: {
      setStatus: (id: string, status: 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED') => http.patch<Booking>(`/bookings/${id}/status`, { status }),
      track: (id: string) => http.get<TrackInfo>(`/bookings/${id}/track`),
      /** Driver trip buttons: START → LOADED → START_DELIVERY → COMPLETE. */
      /** confirmAway: the driver was told the truck is not at the stop (409 TRUCK_FAR / LOCATION_UNKNOWN) and goes on. */
      trip: (id: string, action: TripAction, confirmAway?: boolean) => http.post<TrackInfo>(`/bookings/${id}/trip`, { action, ...(confirmAway ? { confirmAway } : {}) }),
      /** One GPS fix over HTTP (background task, or when the live socket is down). */
      sendLocation: (id: string, fix: BookingLocationInput) => http.post<{ ok: true; stored: boolean }>(`/bookings/${id}/location`, fix),
      /** Fare paid straight to the driver (UPI QR or cash): both sides read it; the customer chooses, the driver confirms. */
      fare: (id: string) => http.get<FarePayment>(`/bookings/${id}/fare`),
      chooseFareMethod: (id: string, method: FareMethod) => http.post<FarePayment>(`/bookings/${id}/fare/method`, { method }),
      sayFarePaid: (id: string) => http.post<FarePayment>(`/bookings/${id}/fare/paid`),
      confirmFare: (id: string, method: FareMethod) => http.post<FarePayment>(`/bookings/${id}/fare/received`, { method }),
      payment: (id: string) => http.get<BookingPaymentState>(`/bookings/${id}/payment`),
      /** Creates the Razorpay order on the server; open checkoutUrl in a browser. */
      startCheckout: (id: string, returnUrl?: string) => http.post<CheckoutStart>(`/bookings/${id}/payment/checkout`, returnUrl ? { returnUrl } : {}),
    },

    maps: {
      config: () => http.get<MapsConfig>('/maps/config'),
      /** Address / city / PIN search. Google Places on the server, else the built-in city list. */
      autocomplete: (body: { input: string; sessionToken?: string; near?: { lat: number; lng: number }; lang?: PlaceAutocompleteInput['lang'] }) =>
        http.post<PlaceSuggestion[]>('/maps/places/autocomplete', body),
      place: (id: string, q: { sessionToken?: string; lang?: 'en' | 'hi' } = {}) => http.get<PlaceResult>(`/maps/places/${encodeURIComponent(id)}`, { ...q }),
      /** Address for a point tapped on the map or from GPS. */
      reverse: (lat: number, lng: number, lang: 'en' | 'hi' = 'en') => http.get<PlaceResult>('/maps/reverse', { lat, lng, lang }),
      route: (body: Partial<RouteRequestInput> & Pick<RouteRequestInput, 'origin' | 'destination'>) => http.post<RoutePlan>('/maps/route', body),
    },

    payments: {
      config: () => http.get<PaymentsConfig>('/payments/config'),
      mine: () => http.get<PaymentRecord[]>('/me/payments'),
      /** For a native Razorpay SDK in a dev build. */
      verify: (body: CheckoutVerifyInput) => http.post<PaymentRecord>('/payments/verify', body),
    },

    /** Supplier side of the load marketplace. */
    loads: {
      post: (body: { [K in keyof PostLoadInput]?: PostLoadInput[K] | string }) => http.post<Load>('/loads', body),
      mine: (q: Q<SupplierLoadsQuery> = {}) => http.get<Paginated<Load>>('/loads/mine', { ...q }),
      mineDetail: (id: string) => http.get<SupplierLoadDetail>(`/loads/mine/${id}`),
      addPhoto: (id: string, file: UploadFile) => http.postForm<Load>(`/loads/${id}/photos`, fileForm(file)),
      removePhoto: (id: string, photoId: string) => http.delete<void>(`/loads/${id}/photos/${photoId}`),
      cancel: (id: string) => http.post<Load>(`/loads/${id}/cancel`),
      acceptQuote: (id: string, quoteId: string) => http.post<SupplierLoadDetail>(`/loads/${id}/quotes/${quoteId}/accept`),
      declineQuote: (id: string, quoteId: string) => http.post<SupplierLoadDetail>(`/loads/${id}/quotes/${quoteId}/decline`),
      invite: (id: string, vehicleId: string) => http.post<SupplierLoadDetail>(`/loads/${id}/invites`, { vehicleId }),
    },

    /** Driver side of the load marketplace. */
    market: {
      list: (q: Q<LoadMarketQuery> = {}) => http.get<Paginated<LoadForDriver> & { location: { lat: number; lng: number } | null }>('/loads', { ...q }),
      /** Loads along the driver's way back (return-load map layer). */
      returnLoads: (q: Q<ReturnLoadsQuery> = {}) => http.get<ReturnLoadsResult>('/loads/return', { ...q }),
      saved: () => http.get<LoadForDriver[]>('/loads/saved'),
      quoted: () => http.get<LoadForDriver[]>('/loads/quoted'),
      requests: () => http.get<LoadInvite[]>('/loads/requests'),
      detail: (id: string) => http.get<LoadForDriver>(`/loads/${id}`),
      accept: (id: string, vehicleId?: string) => http.post<LoadForDriver>(`/loads/${id}/accept`, vehicleId ? { vehicleId } : {}),
      quote: (id: string, body: { amountRupees: number; vehicleId?: string; message?: string }) => http.post<LoadForDriver>(`/loads/${id}/quote`, body),
      withdrawQuote: (id: string) => http.delete<LoadForDriver>(`/loads/${id}/quote`),
      reject: (id: string) => http.post<void>(`/loads/${id}/reject`),
      undoReject: (id: string) => http.delete<void>(`/loads/${id}/reject`),
      save: (id: string) => http.put<{ saved: boolean }>(`/loads/${id}/save`),
      unsave: (id: string) => http.delete<{ saved: boolean }>(`/loads/${id}/save`),
      contact: (id: string) => http.get<{ name: string; businessName: string; phone: string | null }>(`/loads/${id}/contact`),
    },

    trucks: {
      search: (q: Q<TruckSearchQuery> & { city: string; state: string }) =>
        http.get<Paginated<TruckSearchResult> & { tripKm: number | null }>('/trucks/search', { ...q }),
    },

    notifications: {
      list: () => http.get<AppNotification[]>('/notifications'),
      markAllRead: () => http.post<void>('/notifications/read-all'),
    },

    admin: {
      payments: (p: ListParams & { status?: PaymentStatus } = {}) =>
        http.get<Paginated<PaymentRecord> & { config: PaymentsConfig; refundsNeeded: number }>('/admin/payments', { ...p }),
      paymentEvents: () => http.get<AdminPaymentEventRow[]>('/admin/payments/events'),
      refund: (id: string, body: { amount?: number; reason: string }) => http.post<PaymentRecord>(`/admin/payments/${id}/refunds`, body),
      syncPayment: (id: string) => http.post<PaymentRecord>(`/admin/payments/${id}/sync`),
      overview: () => http.get<AdminOverviewStats>('/admin/overview'),
      bookings: (p: ListParams & { status?: BookingStatus } = {}) =>
        http.get<Paginated<Booking>>('/admin/bookings', { ...p }),
      drivers: (p: ListParams & { kycStatus?: KycStatus } = {}) =>
        http.get<Paginated<DriverProfile>>('/admin/drivers', { ...p }),
      suppliers: (p: ListParams & { kycStatus?: KycStatus } = {}) =>
        http.get<Paginated<SupplierProfile>>('/admin/suppliers', { ...p }),
      loads: (p: Q<SupplierLoadsQuery> = {}) => http.get<Paginated<Load>>('/admin/loads', { ...p }),
      user: (id: string) => http.get<AdminUserDetail>(`/admin/users/${id}`),
      reviewKyc: (userId: string, body: { status: 'VERIFIED' | 'REJECTED'; note?: string }) =>
        http.patch<AdminUserDetail>(`/admin/users/${userId}/kyc`, body),
      reviewDocument: (id: string, body: { status: 'APPROVED' | 'REJECTED'; note?: string }) =>
        http.patch<DocumentRecord>(`/admin/documents/${id}`, body),
      /** Path (relative to baseUrl) that streams a document file; needs the bearer token. */
      documentFilePath: (id: string) => `/documents/${id}/file`,
      vehicleQueue: (p: ListParams & { status?: 'PENDING' | 'APPROVED' | 'REJECTED'; evidence?: 'ready' | 'missing' } = {}) =>
        http.get<Paginated<AdminVehicleReviewRow>>('/admin/verification/vehicles', { ...p }),
      reviewVehicle: (id: string, body: { status: 'APPROVED' | 'REJECTED'; note?: string }) => http.patch<Vehicle>(`/admin/vehicles/${id}`, body),
      approveVehicles: (ids: string[]) => http.post<BulkApproveResult>('/admin/vehicles/approve', { ids }),
      /** Record what the admin saw on the Parivahan website. */
      recordVehicleCheck: (id: string, body: VehicleRecordCheckBody) => http.post<Vehicle>(`/admin/vehicles/${id}/record-check`, body),
      recordLicenceCheck: (userId: string, body: LicenceRecordCheckBody) => http.post<DriverLicenceStatus>(`/admin/users/${userId}/licence-check`, body),
      documentQueue: (p: ListParams & { status?: 'PENDING' | 'APPROVED' | 'REJECTED'; type?: DocumentType } = {}) =>
        http.get<Paginated<AdminDocumentReviewRow>>('/admin/verification/documents', { ...p }),
      verificationHistory: (p: ListParams & { kind?: string; action?: string; result?: string } = {}) =>
        http.get<Paginated<AdminVerificationLogRow>>('/admin/verification/history', { ...p }),
    },
    verification: {
      config: () => http.get<VerificationConfig>('/verification/config'),
      session: (id: string) => http.get<VerificationSessionStatus>(`/verification/sessions/${id}`),
    },
  };
}

export interface VerificationConsentBody {
  consent: true;
  consentVersion: string;
  lang: 'en' | 'hi';
}

export type GoodsKartApi = ReturnType<typeof createEndpoints>;
export type { User };
