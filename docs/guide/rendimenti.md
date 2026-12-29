# Rendimenti, vincoli e liquidità disponibile

## Da dove iniziare

Per un deposito già vincolato o un cambio delle condizioni consulta la [guida alla situazione iniziale e alle chiusure](situazione-iniziale.md).

In **Conti** seleziona la matita accanto al nome. In **Caratteristiche del conto** attiva **Remunerazione** per gli interessi sul saldo libero oppure **Vincoli** per il capitale vincolato. Puoi attivarle entrambe. Salva e usa il pulsante corrispondente nella scheda del conto.

Per i nuovi conti entrambe le opzioni sono disattivate. Per i conti già presenti Cashflow attiva le opzioni corrispondenti ai tassi e ai vincoli registrati. Disattivare un’opzione impedisce di aggiungere nuovi tassi o vincoli su quel conto. Le condizioni già inserite restano modificabili e continuano a incidere sui calcoli. Puoi sempre gestire bollo e commissioni del conto in **Conti e carte → Tassi e costi** e scegliere il conto per ricevere gli accrediti.

**Nuovo tasso** e **Nuovo vincolo** elencano solo i conti con l’opzione corrispondente attiva. Un conto che ha già un tasso resta selezionabile: il nuovo lo sostituisce dalla decorrenza scelta e lascia invariato lo storico. Per correggere un tasso registrato usa la matita.

Il conto deve comprendere nel saldo anche le somme già vincolate. Registra le condizioni dalla data per cui disponi di uno storico completo. Puoi provare l’intero flusso nella demo con dati fittizi.

Per il [bollo sui titoli](investimenti.md#bollo-sul-portafoglio-titoli) modifica il portafoglio collegato.

1. In **Conti e carte → Tassi e costi** inserisci il tasso annuo lordo, la decorrenza, il criterio di calcolo e il calendario di pagamento. Per una promozione, aggiungi il tasso ordinario con decorrenza successiva. Una nuova decorrenza sostituisce le condizioni precedenti. Al termine di un periodo senza condizioni successive il tasso diventa zero.
2. Aggiungi un profilo di bollo e le eventuali commissioni. Anche questi profili hanno una decorrenza. Una correzione delle condizioni originali ricalcola lo storico. Le modifiche con decorrenza partono dal giorno scelto.
3. In **Vincoli** indica una quota del saldo già presente sul conto. Se trasferisci capitale da un conto corrente a un deposito, registra prima il giroconto. Inserisci poi il vincolo sul deposito. Scegli la **Decorrenza** e una **Durata** di 3, 6, 12, 24, 36, 48 o 60 mesi. La **Scadenza** si aggiorna automaticamente, usando l’ultimo giorno del mese se necessario. Se inserisci la scadenza a mano, la durata diventa **Personalizzata** e la data resta fissa. Anche i contratti già salvati si riaprono con scadenza fissa.
4. Controlla **Calendario** e, per i movimenti di capitale dei vincoli, **Scadenziario**. In **Interessi** seleziona l’anno e riconcilia interessi, ritenute, commissioni e bollo, anche sui titoli, con l’estratto conto.
5. Confronta in **Panoramica rendimenti** l’importo maturato, quello incassato e le prossime scadenze. Il selettore dell’anno cambia i grafici. Gli indicatori di oggi usano i dati confermati.

## Esempio di controllo

Su un saldo di 10.000 € vincoli 4.000 € dal 1° gennaio al 1° febbraio. Con il 3,65% annuo su base 365, senza costi, e una ritenuta di esempio del 26%, in 31 giorni il vincolo matura 12,40 € lordi, 3,22 € di ritenuta e 9,18 € netti. Fino al 31 gennaio rimangono liberi 6.000 €. Il giorno della scadenza tornano disponibili i 4.000 €. Il capitale è già compreso nel patrimonio. Gli interessi diventano effettivi quando registri o colleghi gli importi accreditati e addebitati.

## Criteri di calcolo

- Il saldo per valuta determina gli interessi sulla quota libera. Usa **Data valuta** su un movimento bancario singolo o associa la colonna nel CSV. Se assente, vale la data del movimento. Un acquisto con carta incide sul conto alla data di addebito. Per personalizzare la valuta di una ricorrenza modifica una singola occorrenza come movimento autonomo. Vedi la [guida della Banca d’Italia al conto corrente](https://economiapertutti.bancaditalia.it/aree-tematiche/conto-corrente/come-funziona-il-conto-corrente/index.html).
- La soglia minima abilita la remunerazione dell’intero saldo idoneo. Il massimale limita la base. Gli scaglioni progressivi remunerano ciascuna fascia, quelli a soglia usano il tasso raggiunto sull’intera base. I saldi negativi non producono interessi attivi.
- ACT/365 e ACT/360 usano divisori fissi. ACT/ACT usa 365 o 366 per ciascun giorno. Il calcolo mantiene le frazioni di centesimo fino alla liquidazione. Arrotonda al centesimo prima il lordo, poi la ritenuta.
- Per la giacenza libera le scadenze ordinarie coincidono con la fine del mese, trimestre, semestre o anno civile. Un cambio di solo tasso con condizioni contigue conserva il periodo di liquidazione. Una revisione datata esplicita conserva il maturato fino alla prossima liquidazione. Alla cessazione e per i cambi delle modalità di pagamento già inseriti come condizioni separate, la stima chiude il periodo. Gli interessi capitalizzati iniziano a produrre interessi dal giorno seguente.
- I vincoli maturano dalla decorrenza inclusa alla scadenza esclusa. Le cedole periodiche seguono il giorno di decorrenza, con adeguamento all’ultimo giorno dei mesi brevi. Il preavviso usa giorni di calendario. Le date non vengono spostate automaticamente per festività.
- Alla scadenza un conto di destinazione diverso riceve il capitale tramite trasferimento interno calcolato. Evita di importare una seconda volta questo trasferimento. Il rinnovo automatico è una proiezione alle stesse condizioni e per lo stesso numero di giorni. Per variare il tasso o svincolare dopo un rinnovo, termina la proiezione e inserisci il nuovo contratto.
- Lo svincolo riguarda il capitale originario richiesto. In caso di uscita parziale il calcolo attribuisce proporzionalmente gli interessi. Puoi conservare o recuperare le cedole nette precedenti e mantenere, perdere o ricalcolare la quota in corso. Le penali fisse si applicano per richiesta. Registra al massimo una richiesta al giorno per vincolo. Cashflow non invia ordini alla banca.

## Stime fiscali e riconciliazione

Le proposte italiane riprendono gli esempi del [calcolatore della Banca d’Italia](https://economiapertutti.bancaditalia.it/strumenti/calcolatori/calcolatore-del-costo-opportunit/). La ritenuta iniziale è 26%. I profili propongono 34,20 € annui oltre 5.000 € di giacenza media per il conto corrente e 0,2% annuo sul saldo di fine periodo per il deposito. Puoi modificare valori, base, periodicità, soglia e costi oppure indicare che la banca sostiene il bollo.

### Primo bollo di un deposito già attivo

Se inizi a monitorare il deposito durante un periodo di rendicontazione, in **Tassi e costi** indica la data dalla quale la banca calcola il primo bollo. Per esempio, con rendiconto annuale su 10.000 € al 31 dicembre e deposito attivo dal 1° gennaio, lo 0,20% vale 20 € anche se hai iniziato il monitoraggio a dicembre. Se hai aperto il deposito durante l’anno, indica l’inizio effettivo del periodo rendicontato.

Su un profilo esistente scegli la matita, **Correggi primo periodo di bollo** e la data. Se hai scelto **Nuovo profilo di bollo** e la decorrenza è già presente sul conto, usa **Modifica profilo esistente** per aprire direttamente la condizione originale. Mantieni la decorrenza e cambia solo **Inizio del primo periodo di bollo**. Controlla l’anteprima prima di confermare. Fino alla conferma vale la decorrenza salvata.

La data aggiunge giorni solo al primo bollo proporzionale sul saldo di chiusura, senza spostare la data del saldo iniziale o creare movimenti passati. L’opzione è disponibile per il primo profilo senza soglia e con periodicità di calendario di 1, 2, 3, 4, 6 o 12 mesi. Una giacenza media o una soglia richiederebbero i saldi dei giorni precedenti.

Apri **Calcolo del bollo** in **Calendario** per verificare base, aliquota, giorni e importo. Il saldo di chiusura comprende i vincoli. Per coprire l’addebito conta la sola liquidità libera del conto. Se prevedi un versamento, verifica la nuova stima perché anche il saldo di chiusura può cambiare.

Il modello stima il bollo per singolo conto in proporzione ai giorni. Non aggrega automaticamente i rapporti presso la stessa banca e non copre tutti i regimi, le esenzioni o gli arrotondamenti contrattuali. Verifica gli importi con il foglio informativo e l’estratto della banca.

Le stime aperte partecipano alla previsione e i costi impegnano il budget. Il patrimonio e i report consuntivi usano i movimenti confermati. Per evitare duplicati collega ciascuna voce al movimento già importato oppure registrala una sola volta. Se la banca accredita un unico netto, separa lordo e ritenuta prima della riconciliazione. Uno scostamento resta visibile. Scollegare una voce conserva il movimento e riapre la previsione. Verifica i collegamenti dopo modifiche retroattive.

## Simulatore

Per ciascuna durata il limite stimato dipende dal giorno con minore liquidità libera prima della scadenza, dalla soglia del conto e dal margine scelto. La simulazione esclude gli interessi sulla giacenza libera del conto selezionato. Considera le uscite programmate, il saldo carte e la quota dei budget residui attribuita a quel conto. Ripartisce il residuo sui giorni restanti, evitando di conteggiare due volte le spese programmate. Puoi modificare il peso delle entrate incerte e maggiorare le uscite.

Il confronto offerte usa interessi semplici a scadenza, costi e ritenute modificabili. Le scadenze progressive ripartiscono lo stesso capitale tra più durate. Le prove sono temporanee. La disponibilità dipende dalla completezza dei movimenti, dai vincoli inseriti e dalle ipotesi scelte.
