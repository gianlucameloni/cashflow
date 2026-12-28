# Centro notifiche

Apri il centro dalla campanella in alto. Il numero indica gli avvisi attivi e diventa rosso se almeno uno è urgente.

Il centro funziona anche senza collegamenti esterni. Gli avvisi si ricavano dai dati presenti quando apri la pagina e si aggiornano quando l’archivio cambia. Seleziona un avviso per raggiungere la sezione collegata. Gli avvisi urgenti compaiono per primi.

- **Liquidità insufficiente** indica la prima giornata dei prossimi 30 giorni, incluso oggi, in cui il conto scende sotto zero. L’importo indica quanto manca a fine giornata, dopo aver sottratto capitale vincolato e uscite in attesa. Conta la liquidità del singolo conto. Un saldo positivo su altri conti non copre il pagamento. Apri **Conti** o il giorno indicato in **Calendario** per controllare gli addebiti, inclusi bolli, commissioni, rate, carte e giroconti.
- **Liquidità sotto soglia** segnala anche il primo saldo libero positivo o nullo inferiore alla soglia impostata prima di una possibile carenza.
- **Carte** elenca gli addebiti di oggi e dei tre giorni successivi. La conferma esplicita del pagamento rimuove l’avviso.
- **Budget** considera spese e impegni mensili e annuali, compreso il riporto. Ogni limite ha la propria soglia di avviso, inizialmente l’80%. **Budget superato** è urgente e indica una spesa effettiva già oltre il limite. **Supererai il budget** segnala un superamento dovuto agli impegni ancora previsti.
- **Rendimenti** segnala svincoli e rinnovi entro sette giorni e l’ultimo giorno delle condizioni di remunerazione in vigore entro quindici. Se hai registrato una modifica futura conta anche il passaggio alle nuove condizioni.
- **Investimenti** mostra la prima rata da confermare per ciascun PAC nei mesi aperti e i titoli posseduti con prezzo assente o vecchio di almeno cinque giorni di calendario.

I riepiloghi riguardano la settimana precedente da lunedì a domenica e il mese precedente. Usano i movimenti confermati e la stessa classificazione del budget. Gli acquisti con carta contano alla data di acquisto. L’addebito dell’estratto non genera una seconda spesa.

## Invio facoltativo

Gli invii sono disattivati all’installazione. I file Compose del progetto inoltrano già le variabili indicate qui sotto. Per abilitarli imposta `CASHFLOW_NOTIFICATIONS=1` e configura solo i canali desiderati sul server. Ricrea il container e verifica lo stato in **Notifiche**. Con uno stack personalizzato riporta le sole variabili che ti servono nella sezione `environment` del servizio.

| Canale | Variabili |
| --- | --- |
| [ntfy](https://docs.ntfy.sh/publish/) | `CASHFLOW_NTFY_URL` con URL HTTPS completo di topic, ad esempio `https://ntfy.example.invalid/cashflow`. Per un topic privato con autenticazione Bearer usa `CASHFLOW_NTFY_TOKEN`. |
| [Telegram](https://core.telegram.org/bots/api#sendmessage) | `CASHFLOW_TELEGRAM_TOKEN` del bot e `CASHFLOW_TELEGRAM_CHAT` con ID della chat autorizzata. |
| Webhook | `CASHFLOW_WEBHOOK_URL` con URL HTTPS che accetta POST JSON nel formato `{"message":"…"}`. Per autenticazione Bearer usa `CASHFLOW_WEBHOOK_TOKEN`. |

Gli URL devono essere raggiungibili dal container e presentare un certificato valido. I reindirizzamenti vengono rifiutati. Conserva token e indirizzi privati fuori dal repository e dai backup condivisi.

Ogni giorno dalle 08:00, ora italiana, il server prepara un solo messaggio per canale. Al riavvio dopo le 08:00 il controllo viene eseguito se manca quello di oggi. Il lunedì include il riepilogo settimanale e il primo giorno del mese quello mensile, se ci sono movimenti confermati. Senza avvisi o riepiloghi non parte alcun messaggio. Le modifiche successive al controllo saranno considerate il giorno seguente. La demo non partecipa agli invii.

Il destinatario riceve data, tipi e conteggi degli avvisi ed eventuale disponibilità dei riepiloghi. Per includere gli importi dei primi tre avvisi di ogni tipo e i totali dei riepiloghi imposta esplicitamente `CASHFLOW_NOTIFY_AMOUNTS=1`. Questa preferenza vale per tutti i canali ed è indipendente dalla modalità riservata nel browser. Nomi, causali, ticker e identificativi finanziari restano locali.

Il file `notifications.sqlite` nel volume dati conserva solo il nome del canale, la data e l’esito dell’ultimo controllo. Per evitare duplicati anche dopo un riavvio gli invii falliti o interrotti non vengono ripetuti quel giorno. In caso di errore verifica destinazione, autorizzazioni e connettività del container. Non esiste un comando di invio dal browser.
