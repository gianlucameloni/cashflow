# Partire dai saldi e consolidare i mesi

## Da dove iniziare

Apri **Impostazioni → Situazione iniziale**. Puoi usare la procedura anche se hai già inserito dati. Le modifiche restano in memoria nel browser fino a **Conferma e salva**. Chiudendo la pagina perdi la bozza. Se hai già uno storico, scarica prima una copia con **Backup JSON** in **Impostazioni → Backup**.

Scegli una data di riferimento fino a oggi. Serve per proporre le date dei nuovi elementi e calcolare il riepilogo. Ogni conto può avere una data diversa. Cambiare la data di riferimento lascia invariate le registrazioni già inserite. Puoi passare direttamente ai passaggi che ti servono.

I grafici della liquidità partono dalla più recente tra la data del primo saldo e la data di inizio del periodo scelto. Se selezioni un conto, vale la sua data di apertura. Il calendario distingue i giorni precedenti (—) da un saldo effettivo di 0 €. Il patrimonio considera anche le valutazioni dei beni e le operazioni dei portafogli. Se manca lo storico per il confronto, il saldo iniziale non appare come un guadagno.

1. **Conti e liquidità**. Inserisci il saldo all’inizio della giornata, compreso il capitale vincolato. In **Caratteristiche del conto** attiva **Vincoli** per inserire contratti e **Remunerazione** per impostare un tasso sul saldo libero. Se disponi del saldo di chiusura del 31 dicembre, usa il 1° gennaio. Inserisci solo movimenti ancora da contabilizzare a partire da quella data.
2. **Carte**. Indica il debito maturato prima della data iniziale della carta e ancora da pagare. Se l’estratto è ancora aperto, lascia selezionata **Estratto ancora aperto** per sommare il debito alle nuove spese del primo ciclo e stimare il bollo alla chiusura. Se l’estratto è chiuso, togli la spunta e inserisci il totale da pagare. Cashflow propone la scadenza del ciclo aperto o, per un estratto chiuso, il primo giorno di addebito a partire dalla data di attivazione, inclusa. Nei mesi brevi usa l’ultimo giorno disponibile. Verifica la data sull’estratto e correggila se necessario. Le date salvate o scelte manualmente restano fisse anche se cambi il giorno di addebito. Puoi indicare un importo complessivo con una scadenza per carta. Se previsto, configura il [bollo della carta](contabilizzazione.md#bollo-sullestratto-della-carta). Il debito iniziale riduce il patrimonio fino al pagamento. Il pagamento riduce saldo e debito insieme. Evita di importare una seconda volta gli acquisti inclusi o il relativo addebito.
3. **Vincoli**. Crea un vincolo per contratto. Seleziona **Vincolo già attivo al saldo iniziale** solo per un contratto già in corso a inizio giornata. La casella permette di ricostruire gli interessi precedenti. Il capitale deve sempre essere compreso nel saldo del conto. La decorrenza originale deve precedere la data iniziale del conto e la scadenza deve essere successiva. Compila capitale originario, condizioni, date e, se necessario, gli svincoli precedenti. Il residuo nominale indica il capitale rimasto dopo questi svincoli. Se hai solo il residuo puoi indicarlo direttamente. Il capitale già sul deposito non richiede un altro giroconto.
4. **Interessi**. Sul vincolo Cashflow stima il maturato fino al giorno prima del saldo iniziale e le cedole pregresse in base alle condizioni inserite. Dopo aver inserito le condizioni, controlla **Situazione all’apertura**. Apri **Rettifica importi calcolati** per correggere ultima liquidazione, importo lordo ancora da liquidare e cedole nette già incassate per la quota residua. Un campo vuoto usa la stima, zero la sostituisce. Le cedole pregresse sono già comprese nei saldi. Sulla giacenza libera, se il tasso decorre dal saldo iniziale, puoi riportare il lordo maturato prima di quel giorno. Questo importo richiede il dato della banca perché mancano le giacenze passate.
5. **Patrimonio**. Puoi creare un [portafoglio](investimenti.md) collegato al corrente o con liquidità presso il broker. Evita di riportare due volte la stessa liquidità. Inserisci beni e passività con valutazioni di fine giornata. I saldi bancari e i debiti delle carte sono già inclusi.
6. **Ricorrenze**. Parti dalla prima operazione che il saldo iniziale non comprende. Verifica gli importi previsti prima della conferma.
7. **Riepilogo**. Controlla il patrimonio di fine giornata, la parte libera dei saldi, i debiti e gli interessi in attesa di liquidazione. Sono inclusi i movimenti confermati del giorno. I saldi iniziali non generano entrate. I conti con data iniziale successiva sono elencati separatamente.

## Ordine e salvataggio

In **Conti**, **Carte di credito**, **Portafogli**, **Strumenti**, **Vincoli** e nelle posizioni della **Panoramica ETF**, quando ci sono almeno due elementi puoi scegliere **Ordina per**. L’ordine iniziale segue l’archivio. I vincoli partono dalle scadenze più vicine, con precedenza al conto selezionato.

Il menu **Ordina per** cambia subito il criterio principale. La freccia accanto al menu inverte solo quel criterio. Gli elementi fissati restano in alto e quelli senza un valore vanno in fondo a parità dei criteri precedenti. Uno zero è un valore valido.

Puoi leggere come **Schede** o **Tabella** gli elenchi di **Conti**, **Carte di credito**, **Tassi e costi**, **Vincoli**, **Panoramica ETF**, **Operazioni**, **Strumenti**, **Dividendi** e **Attività e passività**. Per scegliere la vista preferita apri **Impostazioni → Visualizzazione**. La scelta vale subito per tutti questi elenchi, anche per quelli che avevi impostato uno per uno, e resta in questo browser. In ogni pagina puoi passare all’altra vista e **Visualizzazione** ti mostra dove lo hai fatto.

Nella tabella tocca un’intestazione per ordinare e toccala di nuovo per invertire. L’ordine è lo stesso di **Ordina per**, compresi gli elementi fissati. **Previsto** e **Avvisi** seguono il mese selezionato e non si possono ordinare.

**Tassi e costi**, **Operazioni**, **Dividendi** e **Attività e passività** non hanno **Ordina per**. Qui l’ordine scelto dalle intestazioni vale solo per la tabella, finché resti nella pagina. Le operazioni partono dalle più recenti. In **Tassi e costi** vedi le condizioni in vigore oggi e l’eventuale prossimo tasso. Lo storico è nei dettagli.

La freccia in fondo alla riga apre i dettagli e le azioni. Su uno schermo stretto o con testo ingrandito, le colonne che non entrano passano nei dettagli. Per i vincoli il totale comprende il capitale impegnato oggi. Un vincolo non ancora iniziato mostra un trattino.

Per mettere prima i conti correnti e mostrare per primo quello con più denaro disponibile, apri **Personalizza**.

1. Scegli **Tipologia** e **Personalizzato**. Usa le frecce per portare **Conto corrente** in cima e sistemare gli altri tipi. Puoi scegliere una priorità anche per categorie come l’istituto, il circuito o la classe di attività.
2. Premi **Aggiungi criterio**, scegli **Liquidità libera** e **Decrescente**. Puoi aggiungere un terzo criterio da usare in caso di parità.
3. Se vuoi sezioni espandibili con il subtotale dei saldi contabili di oggi, seleziona **Raggruppa per tipologia**. Questa opzione è disponibile in Conti con Tipologia come primo criterio.
4. Controlla l’anteprima. Usa la puntina per fissare uno o più elementi in alto e le frecce per riordinarli. Con i gruppi attivi, questi conti rientrano solo nel subtotale **In evidenza**.
5. Premi **Salva ordine**. **Annulla** scarta la bozza. **Ripristina predefinito** seguito da **Salva ordine** cancella le preferenze di quell’elenco, incluse le puntine.

Per decidere ogni posizione, scegli **Manuale**, usa le frecce e premi **Salva ordine**. Con **Riordina** puoi cambiare la sequenza. I nuovi elementi vanno in fondo nell’ordine manuale e in quello di archivio. Con i criteri automatici entrano direttamente nella posizione prevista. Il browser ricorda le preferenze per ciascun elenco, separatamente dalla demo. Dashboard e selettori seguono l’ordine scelto. Il conto proposto per i nuovi movimenti rimane invariato.

Gli importi seguono i dati di oggi. La liquidità libera esclude vincoli e uscite in attesa. Il capitale residuo del vincolo esclude gli interessi e diminuisce alla data effettiva di svincolo. Il plafond disponibile tiene conto anche degli acquisti in attesa. Per i portafogli, il valore dei titoli esclude il denaro del broker. **Liquidità broker** usa il saldo del conto broker collegato, anche quando lo condividono più portafogli. I portafogli collegati a un conto corrente non hanno un valore per questo criterio.

La barra in fondo al modulo segnala **Modifiche non salvate**. Usa **Salva** per applicarle. Se il modulo propone **Anteprima modifica**, controlla gli effetti e scegli **Conferma modifica**. Nella situazione iniziale questi passaggi aggiornano la bozza. Per registrarla in archivio scegli **Conferma e salva** nel riepilogo.

In **Conti** e nella **Dashboard** il sottotitolo mostra la banca o il broker anche se coincide con il titolo, insieme alla tipologia. Se manca l’istituto, vedi la sola tipologia. Per un **Conto broker** l’importo indica il denaro presso il broker. I titoli sono nella **Panoramica ETF**.

## Colori di conti e carte

Quando crei o modifichi un conto o una carta, Cashflow suggerisce i colori in base a nome, banca o circuito. Puoi scegliere il colore anche quando crei un nuovo conto broker dal portafoglio. Se usi un conto esistente, puoi modificarne il colore in **Conti**.

Tocca **Usa** accanto al marchio oppure apri **Colori dei marchi** per cercare un nome o una sigla, per esempio Amex. Alcuni marchi hanno più varianti. Le tonalità sono indicative e la ricerca avviene sul dispositivo. Il colore cambia solo quando lo scegli. Il riquadro accanto al pulsante apre il selettore manuale e sopra trovi i valori RGB. Salva per confermare oppure chiudi il modulo per scartare le modifiche.

## Esempio

Al 1° gennaio hai 15.000 € sul conto corrente e 50.000 € sul deposito, di cui 40.000 € vincolati dal 1° luglio precedente. Sulla carta devi ancora pagare 500 € il 15 gennaio. Senza altri movimenti, beni o debiti hai 65.000 € sui conti, 25.000 € liberi e un patrimonio netto di 64.500 €. Dopo l’addebito restano 64.500 € sui conti e 24.500 € liberi. Il patrimonio resta invariato. Il pagamento compare nel calendario e non consuma il budget di gennaio.

## Cambi di condizioni

Per una variazione su un rapporto attivo scegli prima la decorrenza, poi modifica i campi. Verifica l’anteprima e conferma.

- In **Tassi e costi** e **Vincoli** la modifica parte da oggi per impostazione iniziale. Puoi scegliere una data precisa o correggere le condizioni originarie. Passando da ACT/365 ad ACT/360 dal 16 gennaio, i primi 15 giorni mantengono il divisore 365. Le condizioni successive già programmate restano valide. L’anteprima considera anche gli altri prodotti sul conto, per 12 mesi o fino alla scadenza del vincolo. Per cambiare il capitale originario, le date contrattuali o i dati iniziali devi correggere il contratto.
- Le variazioni datate sulla giacenza riportano il maturato alla liquidazione successiva. Le ritenute seguono le condizioni alla liquidazione. Verifica le registrazioni già collegate dopo una correzione storica. I movimenti confermati mantengono gli importi inseriti.
- Per le **Carte di credito** contano le condizioni alla data di acquisto. Cambiando conto o ciclo di pagamento possono risultare due estratti con la stessa chiusura. Verifica gli addebiti personalizzati. Il debito iniziale segue la scadenza inserita a parte.
- In **Ricorrenze** la variazione dalla data scelta parte dalla prima occorrenza utile. La serie precedente finisce prima di quella data. L’anteprima mostra le prime occorrenze. Puoi ancora correggere una sola operazione dal calendario.

## Chiusura e riapertura

In **Periodi** seleziona un mese concluso. Verifica saldi, addebiti, valutazioni e incassi. Le operazioni previste restano fuori dal consuntivo. Le somme da incassare sono stime. Scegli **Consolida mese** e conferma i saldi.

Ogni chiusura salva il riepilogo del mese scelto e protegge le registrazioni fino all’ultimo giorno del mese, inclusi i mesi precedenti. Se vuoi conservare un riepilogo per ogni mese, procedi in ordine cronologico. Una chiusura di marzo dopo quella di gennaio protegge anche febbraio e salva il riepilogo di marzo.

Una modifica che incide sullo storico protetto mostra il confronto con la chiusura e lascia invariato l’archivio. Anche cambi di categoria, data valuta o budget possono richiedere la riapertura a parità di saldo. Per correggere febbraio, apri la prima chiusura che comprende febbraio, scegli **Riapri** e conferma. Vengono rimosse anche le chiusure successive. Le registrazioni restano al loro posto. Ripeti la modifica e consolida di nuovo i mesi verificati.

Il backup JSON comprende le chiusure e la situazione iniziale. Il ripristino verifica i riepiloghi e rispetta le chiusure già presenti. Per sostituire lo storico protetto devi prima riaprirlo. Conserva un backup precedente all’aggiornamento per un eventuale ritorno a una versione che non conosce questi campi.
