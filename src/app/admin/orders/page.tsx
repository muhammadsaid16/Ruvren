"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDayMonthTime, formatNumericDate } from "@/lib/format";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  MessageCircle,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import { showToast } from "@/components/toast";
import { AdminOrder } from "@/lib/admin-data";
import { useAppStore } from "@/lib/store";

export default function AdminOrdersPage() {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "APPROVED" | "REJECTED">("ALL");
  const [search, setSearch] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/orders");
        const data = await res.json();
        if (!ignore && data.ok) {
          setOrders(data.orders || []);
        }
      } catch {
        if (!ignore) {
          showToast(isAr ? "فشل في تحميل الطلبات" : "Failed to load orders", "danger");
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [isAr, refreshKey]);

  const refreshOrders = useCallback(() => {
    setLoading(true);
    setRefreshKey((k) => k + 1);
  }, []);

  const handleAction = async (orderId: string, action: "APPROVE" | "REJECT") => {
    setProcessingId(orderId);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, action }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showToast(
          action === "APPROVE"
            ? (isAr ? "✅ تم اعتماد الطلب وتفعيل اشتراك المشترك بنجاح!" : "✅ Order approved and subscription activated successfully!")
            : (isAr ? "❌ تم رفض الطلب وتحديث حالته" : "❌ Order rejected and status updated"),
          action === "APPROVE" ? "success" : "info"
        );
        refreshOrders();
      } else {
        showToast(data.error || (isAr ? "تعذر تنفيذ الإجراء" : "Failed to perform action"), "danger");
      }
    } catch {
      showToast(isAr ? "حدث خطأ أثناء معالجة الطلب" : "An error occurred while processing order", "danger");
    } finally {
      setProcessingId(null);
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (filter !== "ALL" && o.status !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        o.id.toLowerCase().includes(q) ||
        o.userEmail.toLowerCase().includes(q) ||
        o.userName.toLowerCase().includes(q) ||
        (o.senderPhone && o.senderPhone.includes(q))
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-fg">
            {isAr ? "إدارة طلبات الاشتراكات والتحويلات 💳" : "Subscription Orders & Transfers 💳"}
          </h1>
          <p className="text-xs text-muted-fg mt-1">
            {isAr
              ? "مراجعة مدفوعات InstaPay وتفعيل صلاحيات الـ Pro تلقائياً"
              : "Review InstaPay payments and activate Pro subscriptions"}
          </p>
        </div>

        <button
          onClick={refreshOrders}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface/50 px-3 py-2 text-xs font-semibold text-muted-fg hover:text-fg transition-colors"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          <span>{isAr ? "تحديث القائمة" : "Refresh List"}</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3">
        {/* Status Tabs */}
        <div className="flex w-full md:w-auto overflow-x-auto gap-1 rounded-xl border border-border bg-surface/30 p-1">
          {(["ALL", "PENDING", "APPROVED", "REJECTED"] as const).map((st) => {
            const count =
              st === "ALL" ? orders.length : orders.filter((o) => o.status === st).length;
            const labels = {
              ALL: isAr ? "الكل" : "All",
              PENDING: isAr ? "قيد المراجعة" : "Pending",
              APPROVED: isAr ? "المعتمدة" : "Approved",
              REJECTED: isAr ? "المرفوضة" : "Rejected",
            };
            return (
              <button
                key={st}
                onClick={() => setFilter(st)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  filter === st
                    ? "bg-primary text-on-primary shadow-xs"
                    : "text-muted-fg hover:text-fg"
                }`}
              >
                <span>{labels[st]}</span>
                <span className="rounded-full bg-black/20 px-1.5 py-0.2 text-[10px]">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative w-full md:w-72">
          <Search size={14} className="absolute start-3 top-3 text-muted-fg" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? "بحث برقم الطلب، البريد، أو الهاتف..." : "Search by order ID, email, or phone..."}
            className="ps-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="rounded-2xl border border-border bg-surface/30 overflow-hidden shadow-xs">
        {loading ? (
          <div className="py-12 text-center text-xs text-muted-fg">
            {isAr ? "جاري جلب الطلبات..." : "Fetching orders..."}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-16 text-center flex flex-col items-center justify-center p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary mb-3">
              <ShieldCheck size={22} />
            </div>
            <h3 className="text-sm font-bold text-fg">
              {isAr ? "لا توجد طلبات مسجلة" : "No orders found"}
            </h3>
            <p className="text-xs text-muted-fg mt-1 max-w-sm">
              {filter !== "ALL"
                ? (isAr ? "لا توجد طلبات تطابق الفلتر المحدد حالياً." : "No orders match the selected filter.")
                : (isAr ? "ستظهر هنا كافة طلبات التحويل اليدوي عبر InstaPay فور إرسالها من الطلاب." : "Manual transfer orders via InstaPay will appear here once submitted by students.")}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-border bg-surface/50 text-muted-fg">
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "الطلب وتاريخه" : "Order & Date"}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "بيانات المشترك" : "Subscriber Info"}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "الباقة والقيمة" : "Plan & Amount"}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "طريقة التحويل / الهاتف" : "Payment / Phone"}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "الحالة" : "Status"}</th>
                  <th className="py-3 px-4 text-end font-bold">{isAr ? "الإجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {filteredOrders.map((ord) => {
                  const isPending = ord.status === "PENDING";
                  const isBusy = processingId === ord.id;
                  const dateStr = formatDayMonthTime(ord.createdAt, isAr ? "ar-EG" : "en-US");

                  return (
                    <tr key={ord.id} className="hover:bg-surface-hover/30 transition-colors">
                      {/* ID & Date */}
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-bold text-fg block">{ord.id}</span>
                        <span className="text-[10px] text-muted-fg">{dateStr}</span>
                      </td>

                      {/* User Info */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-fg">{ord.userName}</div>
                        <div className="font-mono text-[10px] text-muted-fg">{ord.userEmail}</div>
                      </td>

                      {/* Plan & Amount */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-primary/15 px-2 py-0.5 font-bold uppercase text-[10px] text-primary border border-primary/20">
                            {ord.planId}
                          </span>
                          <span className="font-mono font-bold text-sm text-fg">
                            {ord.amount} {ord.currency}
                          </span>
                        </div>
                        {ord.expiresAt && (
                          <span className="text-[10px] text-emerald-400 block mt-0.5">
                            {isAr ? "ينتهي:" : "Expires:"} {formatNumericDate(ord.expiresAt, isAr ? "ar-EG" : "en-US")}
                          </span>
                        )}
                      </td>

                      {/* Payment Method & Sender */}
                      <td className="py-3.5 px-4">
                        <span className="block font-semibold uppercase text-fg">
                          {ord.paymentMethod}
                        </span>
                        {ord.senderPhone ? (
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-muted-fg text-[11px]">
                              {ord.senderPhone}
                            </span>
                            <a
                              href={`https://wa.me/2${ord.senderPhone.replace(/\D/g, "")}?text=${encodeURIComponent(
                                isAr
                                  ? `مرحباً ${ord.userName}، تم تفعيل اشتراكك في Ruvren Pro بنجاح!`
                                  : `Hello ${ord.userName}, your Ruvren Pro subscription is active!`
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                              title={isAr ? "مراسلة العميل عبر واتساب" : "Message customer on WhatsApp"}
                              className="text-emerald-400 hover:text-emerald-300"
                            >
                              <MessageCircle size={13} />
                            </a>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-fg font-mono">
                            {isAr ? "تحويل تلقائي / لا يوجد هاتف" : "Automatic / No phone"}
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        {ord.status === "APPROVED" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-400 text-[10px] border border-emerald-500/30">
                            <CheckCircle2 size={11} />
                            <span>{isAr ? "معتمد ومفعل" : "Approved & Active"}</span>
                          </span>
                        ) : ord.status === "REJECTED" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-0.5 font-bold text-red-400 text-[10px] border border-red-500/30">
                            <XCircle size={11} />
                            <span>{isAr ? "مرفوض" : "Rejected"}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-bold text-amber-400 text-[10px] border border-amber-500/30 animate-pulse">
                            <Clock size={11} />
                            <span>{isAr ? "بانتظار التأكيد" : "Pending Confirmation"}</span>
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-end">
                        <div className="flex items-center justify-end gap-1.5">
                          {isPending ? (
                            <>
                              <Button
                                size="sm"
                                disabled={isBusy}
                                onClick={() => handleAction(ord.id, "APPROVE")}
                                className="h-7 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-on-color gap-1"
                              >
                                <CheckCircle2 size={12} />
                                <span>{isAr ? "اعتماد وتفعيل" : "Approve"}</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={isBusy}
                                onClick={() => handleAction(ord.id, "REJECT")}
                                className="h-7 text-[11px] font-bold text-red-400 hover:bg-red-500/10 border-red-500/30"
                              >
                                <span>{isAr ? "رفض" : "Reject"}</span>
                              </Button>
                            </>
                          ) : (
                            <span className="text-[10px] text-muted-fg">
                              {isAr ? "مكتمل" : "Done"}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
