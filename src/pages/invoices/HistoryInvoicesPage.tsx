import React, { useEffect, useMemo } from 'react';
import { IonPage, IonContent, IonHeader, IonToolbar, IonTitle, IonRefresher, IonRefresherContent, IonSpinner } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import { useInvoiceStore } from '../../store/invoiceStore';
import { useAuthStore } from '../../store/authStore';
import { InvoiceItem } from '../../components/ui/InvoiceItem';

export const HistoryInvoicesPage: React.FC = () => {
  const { history: invoices, historyLoading, loadHistory } = useInvoiceStore();
  const token = useAuthStore((s) => s.token);
  const history = useHistory();

  useEffect(() => {
    if (token) loadHistory(token);
  }, [token, loadHistory]);

  const completed = useMemo(
    () => invoices.filter((inv) => {
      const status = String(inv.status || '').toLowerCase();
      return status.includes('заверш') || status.includes('выполнен');
    }),
    [invoices]
  );

  const doRefresh = async (event: CustomEvent) => {
    if (token) await loadHistory(token);
    event.detail.complete();
  };

  return (
    <IonPage>
      <IonHeader className="ion-no-border">
        <IonToolbar className="stng-toolbar">
          <IonTitle className="stng-title">История</IonTitle>
        </IonToolbar>
      </IonHeader>

      <IonContent fullscreen className="stng-content">
        <IonRefresher slot="fixed" onIonRefresh={doRefresh}>
          <IonRefresherContent />
        </IonRefresher>

        <div style={{ padding: '16px 0 120px' }}>
          {historyLoading && completed.length === 0 && (
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '20px' }}>
              <IonSpinner name="crescent" />
            </div>
          )}

          {!historyLoading && completed.length === 0 && (
            <p style={{ margin: '24px 16px', color: 'var(--stng-text-muted, #526680)', textAlign: 'center' }}>
              Выполненных заявок нет
            </p>
          )}

          {completed.map((inv) => (
            <InvoiceItem
              key={inv.id}
              invoice={inv}
              onClick={() => history.push(`/app/invoices/${inv.id}`)}
            />
          ))}
        </div>
      </IonContent>
    </IonPage>
  );
};
