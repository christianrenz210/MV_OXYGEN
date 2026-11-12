import { Head, Link } from '@inertiajs/react';
import { Package, MapPin, CheckCircle, Truck, ClipboardList, Clock, XCircle, Hash, ArrowLeft, Search, ShoppingCart, CreditCard, User } from 'lucide-react';
import { useState } from 'react';

interface Activity {
  action: string;
  description: string;
  created_at: string;
}

interface OrderData {
  order_type: 'rental' | 'sale';
  id: number;
  tracking_number: string;
  status: string;
  created_at: string;
  // Rental fields
  tank_type?: string;
  pickup_type?: string;
  activities?: Activity[];
  delivery_location?: { lat: number; lng: number; address: string };
  pickup_location?: { lat: number; lng: number; address: string };
  // Sale fields
  customer_name?: string;
  total_amount?: number;
  payment_method?: string;
  items?: any[];
  user_id?: number;
}

interface Props {
  order?: OrderData;
  not_found: boolean;
  tracking_number: string;
}

export default function TrackResult({ order, not_found, tracking_number }: Props) {
  const [searchInput, setSearchInput] = useState(tracking_number || '');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      window.location.href = `/track/${searchInput.trim()}`;
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(amount);
  };

  const getPaymentMethodLabel = (method: string) => {
    const labels: Record<string, string> = { cash: 'Cash', gcash: 'GCash', card: 'Card' };
    return labels[method] || method;
  };

  return (
    <>
      <Head title={not_found ? 'Track Order - Not Found' : `Track Order - ${order?.tracking_number}`} />

      <div className="min-h-screen bg-gray-50">
        {/* Nav */}
        <nav className="bg-white shadow-sm border-b">
           <div className="max-w-5xl mx-auto px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center sm:justify-between gap-3">
            <Link href="/" className="text-xl font-bold text-blue-600">MV Oxygen Trading</Link>
            <Link href="/" className="text-sm text-gray-600 hover:text-blue-600 flex items-center">
              <ArrowLeft className="w-4 h-4 mr-1" /> Back to Home
            </Link>
          </div>
        </nav>

        <div className="max-w-3xl mx-auto px-4 py-8">
          {/* Search */}
          <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
             <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Enter tracking number (e.g. MV-O2X7K9L3)"
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>
              <button
                type="submit"
                 className="w-full sm:w-auto px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition-colors"
              >
                Track
              </button>
            </form>
          </div>

          {not_found ? (
            <div className="bg-white rounded-xl shadow-lg p-12 text-center">
              <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <XCircle className="w-10 h-10 text-red-500" />
              </div>
              <h2 className="text-2xl font-bold text-gray-800 mb-2">Order Not Found</h2>
              <p className="text-gray-600 mb-2">
                No order found with tracking number: <strong>{tracking_number}</strong>
              </p>
              <p className="text-sm text-gray-500">
                Please double-check your tracking number and try again.
              </p>
            </div>
          ) : order && order.order_type === 'rental' ? (
            <>
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 shadow-sm">
                <p className="text-sm text-gray-600">Your request receipt is available in your account.</p>
                <Link href={`/user/rentals/${order.id}/track`} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                  View request and receipt
                </Link>
              </div>
              {/* Rental Progress Steps */}
              <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
                 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-6">
                  <h2 className="text-xl font-semibold text-gray-800">Tracking Status</h2>
                  <p className="text-sm text-gray-500">Request #{order.id}</p>
                </div>

                 <div className="overflow-x-auto">
                 <div className="flex items-center justify-center min-w-max px-2">
                  {[
                    { key: 'ordered', label: 'Requested', icon: CheckCircle },
                    { key: 'packed', label: 'Packed', icon: ClipboardList },
                    { key: 'in_transit', label: 'In Transit', icon: Truck },
                    { key: 'delivered', label: 'Delivered', icon: MapPin },
                  ].map((step, index) => {
                    const isActive =
                      step.key === 'ordered'
                        ? ['pending', 'approved', 'in_transit', 'delivered'].includes(order.status)
                        : step.key === 'packed'
                          ? ['approved', 'in_transit', 'delivered'].includes(order.status)
                          : step.key === 'in_transit'
                            ? ['in_transit', 'delivered'].includes(order.status)
                            : order.status === 'delivered';
                    const isCompleted =
                      step.key === 'ordered'
                        ? ['approved', 'in_transit', 'delivered'].includes(order.status)
                        : step.key === 'packed'
                          ? ['in_transit', 'delivered'].includes(order.status)
                          : step.key === 'in_transit'
                            ? order.status === 'delivered'
                            : order.status === 'delivered';

                    return (
                      <div key={step.key} className="flex items-center">
                        <div className="flex flex-col items-center">
                          <div className={`flex items-center justify-center w-12 h-12 rounded-full shrink-0 ${
                            isCompleted ? 'bg-green-500 text-white' :
                            isActive ? 'bg-orange-500 text-white' :
                            'bg-gray-200 text-gray-400'
                          }`}>
                             <step.icon className="w-6 h-6" />
                           </div>
                          <span className={`mt-2 text-sm font-semibold text-center ${
                            isCompleted || isActive ? 'text-gray-900' : 'text-gray-400'
                          }`}>
                            {step.label}
                          </span>
                          {step.key === 'packed' && order.status === 'approved' && (
                            <span className="mt-1 text-xs text-orange-600 font-medium text-center">Preparing your rental</span>
                          )}
                          {step.key === 'in_transit' && order.status === 'in_transit' && (
                            <span className="mt-1 text-xs text-orange-600 font-medium">Your rental is on the way!</span>
                          )}
                          {step.key === 'delivered' && order.status === 'delivered' && (
                            <span className="mt-1 text-xs text-green-600 font-medium text-center max-w-[120px]">Delivery complete!</span>
                          )}
                        </div>
                        {index < 3 && (
                          <div className={`w-16 h-1 mx-1.5 rounded ${
                            index === 0
                              ? (['approved', 'in_transit', 'delivered'].includes(order.status) ? 'bg-green-500' : 'bg-gray-300')
                              : index === 1
                                ? (['in_transit', 'delivered'].includes(order.status) ? 'bg-green-500' : 'bg-gray-300')
                                : (order.status === 'delivered' ? 'bg-green-500' : 'bg-gray-300')
                          }`} />
                        )}
                      </div>
                    );
                 })}
                </div>
              </div>
              </div>

              {/* Tracking Number Banner */}
              <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-xl shadow-lg p-4 mb-6">
                 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div className="flex items-center text-white">
                    <Hash className="w-5 h-5 mr-2" />
                    <span className="text-sm font-medium opacity-90">Tracking Number</span>
                  </div>
                   <span className="text-white font-bold text-lg tracking-wider break-all">{order.tracking_number}</span>
                </div>
              </div>

              {/* Rental Details */}
               <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
                {order.pickup_type === 'delivery' && order.delivery_location && (
                  <div className="bg-white rounded-xl shadow-lg p-6">
                    <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center">
                      <MapPin className="w-5 h-5 mr-2 text-green-500" />
                      Delivery Address
                    </h3>
                    <p className="text-gray-600">{order.delivery_location.address}</p>
                  </div>
                )}
                {order.pickup_type === 'pickup' && order.pickup_location && (
                  <div className="bg-white rounded-xl shadow-lg p-6">
                    <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center">
                      <Package className="w-5 h-5 mr-2 text-red-500" />
                      Pickup Location
                    </h3>
                    <p className="text-gray-600">{order.pickup_location.address}</p>
                  </div>
                )}
                <div className="bg-white rounded-xl shadow-lg p-6">
                  <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center">
                    <Package className="w-5 h-5 mr-2 text-blue-500" />
                    Tank Details
                  </h3>
                  <p className="text-gray-600">{order.tank_type}</p>
                  <p className="text-sm text-gray-500 mt-1">
                    Type: {order.pickup_type === 'delivery' ? 'Delivery' : 'Pickup'}
                  </p>
                </div>
              </div>

              {/* Activity Log */}
              {order.activities && order.activities.length > 0 && (
                <div className="bg-white rounded-xl shadow-lg p-6">
                  <h3 className="text-lg font-semibold text-gray-800 mb-6 flex items-center">
                    <Clock className="w-5 h-5 mr-2 text-blue-500" />
                    Activity Timeline
                  </h3>
                  <div className="relative">
                    {order.activities.map((activity, index) => {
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
                          {order.activities && index < order.activities.length - 1 && (
                            <div className="absolute left-[19px] ml-0.5 w-0.5 h-14 bg-gray-300" style={{ marginTop: '44px' }} />
                          )}
                          <div className={`relative z-10 flex items-center justify-center w-10 h-10 rounded-full shrink-0 ${getColor()} text-white`}>
                            <Icon className="w-5 h-5" />
                          </div>
                           <div className="ml-4 min-w-0 flex-1">
                             <p className="text-sm text-gray-900 font-medium break-words">{activity.description}</p>
                             <p className="text-xs text-gray-500 mt-0.5 break-words">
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
            </>
          ) : order && order.order_type === 'sale' ? (
            <>
              {/* Sale Tracking Content */}
              <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
                 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 mb-6">
                  <h2 className="text-xl font-semibold text-gray-800">Sale Receipt</h2>
                  <p className="text-sm text-gray-500">Sale #{order.id}</p>
                </div>
                 <div className="flex items-center justify-center overflow-x-auto">
                  <div className="flex items-center">
                    <div className="flex flex-col items-center">
                      <div className="flex items-center justify-center w-12 h-12 rounded-full bg-green-500 text-white">
                        <CheckCircle className="w-6 h-6" />
                      </div>
                      <span className="mt-2 text-sm font-semibold text-gray-900">Completed</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tracking Number Banner */}
              <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-xl shadow-lg p-4 mb-6">
                 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div className="flex items-center text-white">
                    <Hash className="w-5 h-5 mr-2" />
                    <span className="text-sm font-medium opacity-90">Tracking Number</span>
                  </div>
                   <span className="text-white font-bold text-lg tracking-wider break-all">{order.tracking_number}</span>
                </div>
              </div>

              {/* Sale Details */}
               <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
                <div className="bg-white rounded-xl shadow-lg p-6">
                  <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center">
                    <User className="w-5 h-5 mr-2 text-blue-500" />
                    Customer
                  </h3>
                  <p className="text-gray-600">{order.customer_name}</p>
                </div>
                <div className="bg-white rounded-xl shadow-lg p-6">
                  <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center">
                    <CreditCard className="w-5 h-5 mr-2 text-green-500" />
                    Payment Method
                  </h3>
                  <p className="text-gray-600">{getPaymentMethodLabel(order.payment_method || '')}</p>
                </div>
              </div>

              {/* Items Table */}
              <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
                <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center">
                  <ShoppingCart className="w-5 h-5 mr-2 text-blue-500" />
                  Items
                </h3>
                <div className="overflow-x-auto">
                   <table className="min-w-max w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-2 px-3 text-gray-600 font-medium">Item</th>
                        <th className="text-center py-2 px-3 text-gray-600 font-medium">Qty</th>
                        <th className="text-right py-2 px-3 text-gray-600 font-medium">Price</th>
                        <th className="text-right py-2 px-3 text-gray-600 font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(order.items || []).map((item: any, idx: number) => (
                        <tr key={idx} className="border-b border-gray-100">
                          <td className="py-2 px-3 text-gray-800">{item.tank_type || item.product_name || `Item ${idx + 1}`}</td>
                          <td className="py-2 px-3 text-center text-gray-600">{item.quantity}</td>
                          <td className="py-2 px-3 text-right text-gray-600">{formatCurrency(item.price || 0)}</td>
                          <td className="py-2 px-3 text-right text-gray-800 font-medium">{formatCurrency((item.price || 0) * item.quantity)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={3} className="text-right py-3 px-3 text-gray-700 font-semibold">Total</td>
                        <td className="text-right py-3 px-3 text-gray-900 font-bold text-base">{formatCurrency(order.total_amount || 0)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-lg p-6">
                <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center">
                  <Clock className="w-5 h-5 mr-2 text-blue-500" />
                  Purchase Date
                </h3>
                <p className="text-gray-600">
                  {new Date(order.created_at).toLocaleDateString('en-PH', {
                    year: 'numeric', month: 'long', day: 'numeric',
                    hour: '2-digit', minute: '2-digit'
                  })}
                </p>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <footer className="bg-white border-t mt-12 py-6">
          <div className="max-w-5xl mx-auto px-4 text-center text-sm text-gray-500">
            &copy; {new Date().getFullYear()} MV Oxygen Trading. All rights reserved.
          </div>
        </footer>
      </div>
    </>
  );
}
