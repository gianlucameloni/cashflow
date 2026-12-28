# Manutenzione e recupero dei dati

## Prima di aggiornare

Esporta il backup JSON da **Impostazioni → Backup** e conserva una copia del volume su un altro dispositivo. All’avvio della nuova immagine il database passa dalla revisione SQLite 1 alla 2. Prima della migrazione il server crea una copia SQLite autonoma e un JSON in `/data/backups`. Servono spazio sufficiente e permessi di scrittura. Le copie di migrazione sono escluse dalla pulizia automatica.

Se devi tornare alla versione precedente, spegni il container e conserva il volume aggiornato. In un volume separato copia il file `migration-1-*.sqlite` come `cashflow.sqlite` e avvia l’immagine precedente su quel volume. Il vecchio server rifiuta il database aggiornato. Le modifiche successive alla migrazione restano nel volume aggiornato.

## Copie giornaliere e diagnostica

Il server verifica l’archivio all’avvio e ogni ora. Controlla SQLite, la validità dei dati e i riepiloghi dei periodi chiusi. Al primo controllo della giornata, ora italiana, salva il registro corrente come `daily-AAAA-MM-GG.json` in `/data/backups`. Ai controlli successivi verifica la copia senza sovrascriverla. Una copia del primo giorno può quindi essere vuota su una nuova installazione. Il pulsante **Verifica ora** esegue lo stesso controllo. Per salvare lo stato più recente scarica un backup da **Impostazioni → Backup**.

Per impostazione iniziale rimangono le ultime 30 copie giornaliere. In Compose puoi cambiare il numero tramite `CASHFLOW_BACKUP_DAYS`, da 1 a 3650. Ridurlo elimina le copie giornaliere eccedenti al controllo successivo. Il server conserva le ultime 30 revisioni del registro nel database, indipendentemente da questa variabile. Considera lo spazio occupato da entrambe le serie di copie e dai file di migrazione. Ogni revisione contiene il registro completo, comprese le quotazioni.

Le copie locali condividono il volume con l’archivio. Proteggi anche il loro accesso e mantieni una copia esterna. Il file JSON contiene dati finanziari in chiaro. La versione 1 del formato ha un involucro con data e versione. Il ripristino accetta anche il vecchio JSON privo di involucro. Il file esportato non contiene le revisioni precedenti, le chiavi del server o le preferenze del browser.

## Ripristinare

1. Apri **Impostazioni → Manutenzione** nell’archivio reale. In demo la cronologia reale è esclusa.
2. Scegli una copia o una modifica. La riga di una modifica mostra lo stato subito precedente. Anche il salvataggio delle quotazioni automatiche può generare una revisione.
3. Controlla le differenze, il patrimonio valutato a oggi e il numero di movimenti. Puoi scaricare la copia o ripristinarla per intero. Conferma solo se intendi annullare anche le modifiche successive.
4. Per il recupero singolo, **Cestino** filtra le revisioni che hanno eliminato movimenti, conti, carte, budget, obiettivi, fondi, attività, passività o condizioni di rendimento. Nell’anteprima scegli **Recupera** per l’elemento assente. Se mancano collegamenti ripristina prima i record collegati. Le operazioni complesse come la conversione di un obiettivo possono richiedere il recupero dell’intera versione per mantenere coerenti tutti i dati.
5. Le modifiche che alterano periodi consolidati richiedono la riapertura separata in **Periodi**. Ricarica se un altro dispositivo ha aggiornato l’archivio.

## Versione

La schermata riporta canale, versione e commit inclusi nell’immagine. **Verifica su GitHub** invia una richiesta manuale alle API pubbliche del progetto. Legge la release Stable o cerca una pubblicazione GHCR riuscita fra gli ultimi cinque workflow Edge completati con successo. Nessun aggiornamento viene installato automaticamente.
