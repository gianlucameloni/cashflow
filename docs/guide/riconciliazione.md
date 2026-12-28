# Confrontare estratti e saldi

## Verifica un conto

In **Riconciliazione**, seleziona un conto e inserisci la data e il saldo contabile di fine giornata dell’estratto. Cashflow confronta quel valore con il saldo calcolato dai movimenti contabilizzati alla data scelta e dagli addebiti carta. Lo scarto è il saldo della banca meno quello di Cashflow.

**Salva confronto** memorizza il riferimento nel backup JSON senza cambiare disponibilità, spese o patrimonio. Se correggi un vecchio movimento, gli scarti vengono ricalcolati. Due importi uguali possono comunque nascondere errori che si compensano. Verifica anche le singole righe. Dopo 31 giorni il confronto viene segnalato come da aggiornare.

In **Conti → Rettifica saldo…** puoi registrare una rettifica se, dopo le verifiche, resta uno scarto. Questa azione cambia il saldo e il patrimonio, esclude la rettifica dalle spese e salva il riferimento. Per rimuovere soltanto un riferimento usa **Rimuovi** in Riconciliazione.

## Importa l’estratto

Se hai già registrato una spesa in attesa, verifica la proposta **Abbina e contabilizza** anche quando la data automatica è passata. La [data di acquisto](contabilizzazione.md) resta invariata. Il saldo segue la data dell’estratto.

Apri **Movimenti → Importa**, oppure scegli **Importa estratto conto** in **Movimenti** o **Riconciliazione**. Verifica il conto o la carta, poi scegli un CSV con intestazioni univoche, importi in euro e segno negativo per gli addebiti. Il limite è 2 MB per file. Le mappature delle colonne vengono conservate nel browser per singolo conto, carta o portafoglio.

- Verifica data, descrizione, importo e gli eventuali campi facoltativi. Se disponibile, abbina la divisa per escludere le righe diverse da EUR. La categoria e l’esercente seguono il CSV, poi le regole e infine lo storico coerente con descrizione e segno del movimento.
- **Solo righe da verificare** mostra le anomalie e le corrispondenze. Il filtro conserva le altre selezioni. Il totale nell’anteprima riguarda tutto il file.
- Lascia **Ignora** per operazioni già presenti, per il totale di un eseguito registrato in Investimenti e per il saldo carta già addebitato. **Nuovo movimento** crea una riga aggiuntiva anche se Cashflow segnala un possibile doppione. Usa questa opzione solo per operazioni effettivamente distinte.
- Per una previsione o una rata stimata puoi scegliere **Conferma**. La ricerca considera scostamenti fino a tre giorni e, a parità di descrizione, anche importi diversi. La singola rata assume la data e l’importo del CSV. Le altre scadenze restano in calendario.
- Per il pagamento di una carta verifica conto di addebito e importo dell’estratto. **Registra pagamento** indica la data effettiva di pagamento senza duplicare gli acquisti. Se registri gli addebiti sul conto della carta, verifica che il saldo dell’estratto non venga importato di nuovo come rimborso.
- Per un giroconto scegli il secondo conto. Se l’altro estratto contiene già un movimento semplice di segno opposto nella stessa data, la causale di trasferimento può suggerire **Converti in giroconto**. Questa scelta sostituisce la registrazione precedente e collega i due conti. Nell’estratto successivo ignora la seconda copia.

Tutte le righe selezionate vengono salvate insieme. **Elimina … movimenti aggiunti** rimuove solo le operazioni create dal lotto, incluse le loro eventuali modifiche successive. Gli abbinamenti restano attivi. Per annullare anche gli abbinamenti recupera la versione precedente in **Manutenzione** finché compare fra le ultime 30 modifiche dell’archivio locale. Il recupero completo annulla anche le modifiche successive. Conserva un backup prima dell’importazione. I periodi consolidati restano protetti.

Per acquisti e vendite usa [Operazioni → Importa CSV](investimenti.md). Un eseguito importato e il suo movimento di cassa devono essere contabilizzati una sola volta.
