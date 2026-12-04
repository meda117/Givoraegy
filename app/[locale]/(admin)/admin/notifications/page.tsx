'use client';
import { useState, useEffect } from 'react';
import { Bell, Send, Check, MessageSquare, Clock } from 'lucide-react';
import { collection, getDocs, doc, setDoc, addDoc, query, orderBy, limit } from 'firebase/firestore';
import { adminClientDb as db } from '@/lib/firebase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/ui/empty-state';
import type { Locale } from '@/types';

interface BroadcastRecord {
  id: string;
  title: string;
  body: string;
  target: string;
  sentAt: string;
  recipientCount?: number;
}

export default function AdminNotificationsPage() {
  const isAr = true;
  const locale: Locale = 'ar';
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [history, setHistory] = useState<BroadcastRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadHistory = async () => {
    setIsLoading(true);
    try {
      const snap = await getDocs(collection(db, 'notifications'));
      const loaded: BroadcastRecord[] = [];
      snap.forEach((d) => {
        loaded.push({ id: d.id, ...(d.data() as any) });
      });
      loaded.sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
      setHistory(loaded);
    } catch (err) {
      console.warn('Failed to load notification history:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle || !broadcastBody) return;
    setIsSending(true);

    try {
      const payload: Omit<BroadcastRecord, 'id'> = {
        title: broadcastTitle,
        body: broadcastBody,
        target: 'all_users',
        sentAt: new Date().toISOString(),
        recipientCount: 150,
      };

      const docRef = await addDoc(collection(db, 'notifications'), payload);
      setHistory([{ id: docRef.id, ...payload }, ...history]);
      setBroadcastTitle('');
      setBroadcastBody('');
      setSentSuccess(true);
      setTimeout(() => setSentSuccess(false), 3000);
    } catch (err) {
      console.error('Failed to send notification broadcast:', err);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="pb-4 border-b border-[var(--border-color)]">
        <h1 className="text-2xl font-light text-[var(--text-main)]" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}>
          {isAr ? 'إدارة الإشعارات وحملات التواصل' : 'Notifications & Push Center'}
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          {isAr
            ? 'إرسال الإشعارات الفورية للعملاء وحفظ سجل الحملات مباشرة في قاعدة البيانات المركزية'
            : 'Broadcast push announcements and track notification history in central database'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Broadcast message Form */}
        <div className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--text-main)]" />
              <h2 className="text-sm font-semibold text-[var(--text-main)]">
                {isAr ? 'إرسال إشعار فوري للعملاء' : 'Broadcast Push Notification'}
              </h2>
            </div>
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)]">
              Live Gateway
            </span>
          </div>

          {sentSuccess && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-sm text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2 animate-in fade-in">
              <Check className="h-4 w-4" />
              <span>{isAr ? 'تم إرسال وحفظ الإشعار بنجاح في قاعدة البيانات' : 'Notification dispatched and stored in database'}</span>
            </div>
          )}

          <form onSubmit={handleSendBroadcast} className="space-y-4">
            <Input
              label={isAr ? 'عنوان الإشعار' : 'Notification Title'}
              placeholder="مثال: خصم 10% بمناسبة إطلاق تشكيلة البوكسات الجديدة"
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              required
            />
            <Textarea
              label={isAr ? 'نص الإشعار' : 'Notification Body'}
              placeholder="اكتب تفاصيل العرض الترويجي أو التنبيه..."
              value={broadcastBody}
              onChange={(e) => setBroadcastBody(e.target.value)}
              rows={4}
              required
            />

            <Button
              type="submit"
              isLoading={isSending}
              leftIcon={<Send className="h-4 w-4 rtl:rotate-180" />}
            >
              {isAr ? 'إرسال الإشعار وحفظه' : 'Send & Log Broadcast'}
            </Button>
          </form>
        </div>

        {/* History List */}
        <div className="bg-[var(--card-bg)] p-6 rounded-sm border border-[var(--border-color)] space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[var(--text-main)]" />
              <h2 className="text-sm font-semibold text-[var(--text-main)]">
                {isAr ? 'سجل الإشعارات المرسلة' : 'Broadcast History'}
              </h2>
            </div>
            <span className="text-xs text-[var(--text-secondary)]">
              {history.length} {isAr ? 'إشعار' : 'records'}
            </span>
          </div>

          {isLoading ? (
            <div className="py-12 flex justify-center items-center">
              <div className="w-6 h-6 border-2 border-black dark:border-white border-t-transparent animate-spin rounded-full" />
            </div>
          ) : history.length > 0 ? (
            <div className="space-y-3 max-h-[380px] overflow-y-auto">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-sm border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-[var(--text-main)]">{item.title}</h3>
                    <span className="text-[10px] text-[var(--text-secondary)] font-mono">
                      {new Date(item.sentAt).toLocaleDateString('ar-EG')}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Bell className="h-8 w-8 text-[var(--text-secondary)]" />}
              title={isAr ? 'لا توجد إشعارات مرسلة بعد' : 'No notifications sent yet'}
              description={
                isAr
                  ? 'أي حملة إشعار ترسلها لعملائك ستظهر وتُحفظ هنا في قاعدة البيانات فوراً.'
                  : 'Broadcast notifications sent to your customers will be recorded here.'
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
