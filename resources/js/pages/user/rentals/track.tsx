import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head } from '@inertiajs/react';
import { Package, MapPin, CheckCircle, Truck, ArrowLeft, ClipboardList, Clock, XCircle, Hash } from 'lucide-react';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { type TravelEta } from '@/components/rider/types';
import { RentalReceiptButton, type RentalReceiptData } from '@/components/rentals/rental-receipt';

interface Activity {
  action: string;
  description: string;
  created_at: string;
}

/** What was ordered and what is left to pay (UserRentalController::trackOrder). */
interface TrackOrder {
  tank_type: string;
  tank_size: string | null;
  quantity: number;
  unit_price: number | null;
  content: number | null;
  deposit: number | null;
  delivery_fee: number | null;
  vat?: number | null;
  total: number;
  payment_type: string | null;
  payment_method: string | null;
  pay_on_arrival: number;
  balance: number;
}

const peso = (n: number | null | undefined) =>
  `₱${Number(n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Props {
  breadcrumbs?: BreadcrumbItem[];
  flash?: { new_request_id?: number | null };
  rental?: {
    id: number;
    tracking_number?: string;
    tank_type: string;
    status: string;
    pickup_type: string;
    created_at: string;
    activities?: Activity[];
    order?: TrackOrder;
    receipt?: RentalReceiptData;
    /** The delivery's date and the drive from the store, while it is still to come. */
    delivery_schedule?: { date: string; eta: TravelEta | null };
    delivery_location?: {
      lat: number;
      lng: number;
      address: string;
    };
    pickup_location?: {
      lat: number;
      lng: number;
      address: string;
    };
  };
}

export default function RentalTracking({ 
  breadcrumbs = [{ title: 'Dashboard', href: '/user/dashboard' }],
  rental,
  flash,
}: Props) {
  const breadcrumbsWithTrack: BreadcrumbItem[] = [
    ...breadcrumbs,
    { title: 'Track Delivery', href: `/user/rentals/${rental?.id}/track` }
  ];

  if (!rental) {
    return (
      <AppLayout>
        <Head title="Rental Not Found" />
       <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 sm:p-6 w-full">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100 mb-4">Rental Not Found</h1>
            <a href="/user/dashboard" className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300">
              Return to Dashboard
            </a>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <Head title={`Track Delivery - ${rental.tank_type}`} />
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6 w-full">
        {/* Breadcrumbs */}
        <div className="flex items-center space-x-2 text-sm text-muted-foreground mb-6">
          <Breadcrumbs breadcrumbs={breadcrumbsWithTrack} />
        </div>

        {/* Header */}
        <div className="mb-8">
           <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-800 dark:text-gray-100 mb-2">Track Delivery</h1>
              <p className="text-gray-600 dark:text-gray-400">
                {rental.tank_type} - {rental.pickup_type === 'delivery' ? 'Delivery' : 'Pickup'}
              </p>
            </div>
            <a
              href="/user/dashboard"
              className="flex items-center text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Dashboard
            </a>
          </div>
        </div>

        {rental.receipt && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
            <div>
              <p className="font-semibold text-gray-900 dark:text-gray-100">Receipt {rental.receipt.number}</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{rental.receipt.payment_status} · View or print your request receipt anytime.</p>
            </div>
            <RentalReceiptButton receipt={rental.receipt} autoOpen={flash?.new_request_id === rental.id} />
          </div>
        )}

        {/* Tracking Timeline */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 mb-6">
           <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-6">
            <h2 className="text-xl font-semibold text-gray-800 dark:text-gray-100">Tracking Status</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">Request #{rental.id} &middot; {new Date(rental.created_at).toLocaleDateString()}</p>
          </div>

          {/* Horizontal Steps */}
           <div className="overflow-x-auto">
           <div className="flex items-center justify-center min-w-max px-2">
            {(() => {
              const steps = [
                { key: 'pending', label: 'Rental Request Placed', icon: CheckCircle },
                { key: 'approved', label: 'Confirmed', icon: ClipboardList },
                { key: 'preparing', label: 'Preparing', icon: Package },
                { key: 'in_transit', label: 'Out for Delivery', icon: Truck },
                { key: 'delivered', label: 'Delivered', icon: MapPin },
              ];
              const currentIndex = steps.findIndex(step => step.key === rental.status);
              const lastIndex = steps.length - 1;

              return steps.map((step, index) => {
                const isCompleted = currentIndex === -1
                  ? false
                  : (index < currentIndex || (index === currentIndex && index === lastIndex));
                const isActive = currentIndex !== -1 && index === currentIndex && index !== lastIndex;

                return (
                  <div key={step.key} className="flex items-center">
                    {/* Step Circle + Label */}
                    <div className="flex flex-col items-center">
                      <div className={`flex items-center justify-center w-12 h-12 rounded-full shrink-0 ${
                        isCompleted ? 'bg-green-500 text-white' :
                        isActive ? 'bg-orange-500 text-white' :
                        'bg-gray-200 text-gray-400 dark:bg-gray-700 dark:text-gray-500'
                      }`}>
                         <step.icon className="w-6 h-6" />
                       </div>
                      <span className={`mt-2 text-sm font-semibold text-center ${
                        isCompleted || isActive ? 'text-gray-900 dark:text-gray-100' : 'text-gray-400 dark:text-gray-500'
                      }`}>
                        {step.label}
                      </span>
                      {step.key === 'preparing' && rental.status === 'preparing' && (
                        <span className="mt-1 text-xs text-orange-600 font-medium text-center">Preparing your order</span>
                      )}
                      {step.key === 'in_transit' && rental.status === 'in_transit' && (
                        <span className="mt-1 text-xs text-orange-600 font-medium">Your order is on the way!</span>
                      )}
                      {step.key === 'delivered' && rental.status === 'delivered' && (
                        <span className="mt-1 text-xs text-green-600 font-medium text-center max-w-[120px]">Delivery complete!</span>
                      )}
                    </div>
                    {/* Connector line */}
                    {index < lastIndex && (
                      <div className={`w-16 h-1 mx-1.5 rounded ${
                        currentIndex !== -1 && currentIndex > index ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-700'
                      }`} />
                    )}
                  </div>
                );
              });
            })()}
          </div>
        </div>
        </div>

        {/* Tracking Number */}
        {rental.tracking_number && (
          <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-xl shadow-lg p-4 mb-6">
             <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div className="flex items-center text-white">
                <Hash className="w-5 h-5 mr-2" />
                <span className="text-sm font-medium opacity-90">Tracking Number</span>
              </div>
               <span className="text-white font-bold text-lg tracking-wider break-all">{rental.tracking_number}</span>
            </div>
          </div>
        )}

        {/* Delivery Status Details */}
         <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
          {rental.pickup_type === 'delivery' && rental.delivery_location && (
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
              <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 mb-3 flex items-center">
                <MapPin className="w-5 h-5 mr-2 text-green-500" />
                Delivery Address
              </h3>
              <p className="text-gray-600 dark:text-gray-400">{rental.delivery_location.address}</p>
            </div>
          )}

          {rental.delivery_schedule && (
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
              <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 mb-3 flex items-center">
                <Truck className="w-5 h-5 mr-2 text-blue-500" />
                Delivery Schedule
              </h3>
              <p className="text-gray-800 dark:text-gray-100">{rental.delivery_schedule.date}</p>
              {rental.delivery_schedule.eta && (
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                  {rental.delivery_schedule.eta.arrival
                    ? `Arrives about ${rental.delivery_schedule.eta.arrival} · `
                    : 'Travel time from our store: '}
                  {rental.delivery_schedule.eta.label}
                </p>
              )}
            </div>
          )}

          {rental.pickup_type === 'pickup' && rental.pickup_location && (
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
              <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 mb-3 flex items-center">
                <Package className="w-5 h-5 mr-2 text-red-500" />
                Pickup Location
              </h3>
              <p className="text-gray-600 dark:text-gray-400">{rental.pickup_location.address}</p>
            </div>
          )}

          {rental.order && (
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 sm:col-span-2">
              <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 mb-4 flex items-center">
                <Package className="w-5 h-5 mr-2 text-blue-500" />
                Rental Details
              </h3>

              <div className="flex items-start justify-between gap-4 border-b border-gray-100 pb-4 dark:border-gray-700">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 dark:text-gray-100">{rental.order.tank_type}</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {rental.order.tank_size ? `Size: ${rental.order.tank_size} · ` : ''}
                    {rental.pickup_type === 'delivery' ? 'Delivery' : 'Pickup'}
                  </p>
                  {rental.order.unit_price !== null && (
                    <p className="text-sm text-gray-500 dark:text-gray-400">{peso(rental.order.unit_price)} per cylinder</p>
                  )}
                </div>
                <p className="flex-none text-sm font-semibold text-gray-700 dark:text-gray-200">× {rental.order.quantity}</p>
              </div>

              <dl className="mt-4 space-y-1.5 text-sm">
                {rental.order.content !== null && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-gray-500 dark:text-gray-400">Content ({rental.order.quantity} × {peso(rental.order.unit_price)})</dt>
                    <dd className="text-gray-800 dark:text-gray-100">{peso(rental.order.content)}</dd>
                  </div>
                )}
                {!!rental.order.deposit && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-gray-500 dark:text-gray-400">Tank Deposit (refundable)</dt>
                    <dd className="text-gray-800 dark:text-gray-100">{peso(rental.order.deposit)}</dd>
                  </div>
                )}
                {rental.pickup_type === 'delivery' && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-gray-500 dark:text-gray-400">Delivery Fee</dt>
                    <dd className="text-gray-800 dark:text-gray-100">{peso(rental.order.delivery_fee)}</dd>
                  </div>
                )}
                {!!rental.order.vat && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-gray-500 dark:text-gray-400">VAT (12%)</dt>
                    <dd className="text-gray-800 dark:text-gray-100">{peso(rental.order.vat)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3 border-t border-gray-100 pt-2 font-semibold dark:border-gray-700">
                  <dt className="text-gray-800 dark:text-gray-100">Order Total</dt>
                  <dd className="text-gray-900 dark:text-gray-100">{peso(rental.order.total)}</dd>
                </div>
                <div className="flex justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
                  <dt>Payment</dt>
                  <dd>
                    {rental.order.payment_type === 'deposit' ? 'Deposit' : 'Full Payment'} · {rental.order.payment_method === 'gcash' ? 'GCash' : 'Cash'}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className={`rounded-lg p-3 ${rental.order.pay_on_arrival > 0 ? 'bg-amber-50 border border-amber-200 dark:bg-amber-900/20 dark:border-amber-800' : 'bg-emerald-50 border border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800'}`}>
                  <p className="text-xs text-gray-600 dark:text-gray-300">
                    {rental.pickup_type === 'delivery' ? 'To pay when your tank is delivered' : 'To pay when you pick up your tank'}
                  </p>
                  <p className={`text-xl font-bold ${rental.order.pay_on_arrival > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                    {rental.order.pay_on_arrival > 0 ? `${peso(rental.order.pay_on_arrival)} cash` : 'Nothing to pay'}
                  </p>
                  {rental.order.pay_on_arrival === 0 && rental.order.payment_method === 'gcash' && (
                    <p className="text-xs text-gray-500 dark:text-gray-400">Paid by GCash when you ordered.</p>
                  )}
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-900/40">
                  <p className="text-xs text-gray-600 dark:text-gray-300">Outstanding balance</p>
                  <p className={`text-xl font-bold ${rental.order.balance > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>{peso(rental.order.balance)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {rental.order.balance > 0 ? 'Still owed after that payment, paid once the tank is delivered.' : 'Nothing owed after that payment.'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Activity Log */}
        {rental.activities && rental.activities.length > 0 && (
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
            <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 mb-6 flex items-center">
              <Clock className="w-5 h-5 mr-2 text-blue-500" />
              Activity Timeline
            </h3>
            <div className="relative">
              {rental.activities.map((activity, index) => {
                const getIcon = () => {
                  switch (activity.action) {
                    case 'rental_request': return CheckCircle;
                    case 'rental_approved': return CheckCircle;
                    case 'rental_dispatched': return Truck;
                    case 'rental_rejected': return XCircle;
                    case 'rental_completed': return MapPin;
                    default: return Clock;
                  }
                };
                const getColor = () => {
                  switch (activity.action) {
                    case 'rental_request': return 'bg-blue-500';
                    case 'rental_approved': return 'bg-green-500';
                    case 'rental_dispatched': return 'bg-orange-500';
                    case 'rental_rejected': return 'bg-red-500';
                    case 'rental_completed': return 'bg-green-500';
                    default: return 'bg-gray-500';
                  }
                };
                const Icon = getIcon();

                return (
                   <div key={index} className="flex items-start mb-6 last:mb-0 min-w-0">
                    {index < rental.activities.length - 1 && (
                      <div className="absolute left-[19px] ml-0.5 w-0.5 h-14 bg-gray-300 dark:bg-gray-700" style={{ marginTop: '44px' }} />
                    )}
                    <div className={`relative z-10 flex items-center justify-center w-10 h-10 rounded-full shrink-0 ${getColor()} text-white`}>
                      <Icon className="w-5 h-5" />
                    </div>
                     <div className="ml-4 min-w-0 flex-1">
                       <p className="text-sm text-gray-900 dark:text-gray-100 font-medium break-words">{activity.description}</p>
                       <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 break-words">
                        {new Date(activity.created_at).toLocaleDateString('en-PH', {
                          year: 'numeric', month: 'long', day: 'numeric',
                          hour: '2-digit', minute: '2-digit'
                        })}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
