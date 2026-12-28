# Investimenti in euro

## Configurare Directa e SWDA

1. In **Investimenti → Portafogli** scegli **Nuovo portafoglio**. Puoi farlo anche nel passaggio **Patrimonio** della situazione iniziale.
2. Scegli dove si trova la liquidità.
   - **In un conto esistente** collega il conto di regolamento. Acquisti e vendite ne aggiornano il saldo. Se hai 20.000 € sul corrente e 5.000 € in titoli, il totale degli investimenti è 5.000 €. Il patrimonio comprende entrambi.
   - **Presso il broker** scegli un conto broker già registrato oppure inserisci il saldo iniziale della sola liquidità e la data. Cashflow crea il conto insieme al portafoglio. Se dai al portafoglio un nome come «Risparmio», puoi indicare «Directa» nel campo **Broker** per mostrarlo sotto il nome del conto. I versamenti successivi dal corrente sono giroconti. Il totale aggregato include ogni conto broker una sola volta, anche se condiviso fra portafogli.

   Se avevi già registrato la liquidità del broker come conto corrente, modifica la tipologia in **Conti → Conto broker** prima di creare altri conti. I periodi consolidati restano protetti. I collegamenti esistenti si conservano. Cambiare il conto collegato a un portafoglio sposta anche le sue operazioni storiche.
3. In **Strumenti** trovi la proposta SWDA. Verifica ISIN `IE00B4L5Y983`, mercato `XMIL` e negoziazione in euro. La [scheda iShares](https://www.ishares.com/it/professionisti/it/prodotti/251882/) distingue la quotazione di Milano da quelle di Londra e Zurigo. Classe e area geografica sono etichette assegnate al fondo intero.
4. In **Operazioni** scegli **Posizione iniziale** e riporta quantità e prezzo medio di carico alla data di partenza. Puoi farlo anche dal passaggio **Patrimonio** della situazione iniziale. Se un’attività manuale rappresenta gli stessi titoli, selezionala per azzerarla da quella data dopo conferma. Controlla prima eventuali valutazioni successive.
5. In **Quotazioni** registra il prezzo di chiusura in euro alla data iniziale e le successive valorizzazioni, oppure abilita il recupero automatico. Senza una quotazione disponibile il patrimonio usa il costo. Con una quotazione precedente usa l’ultima nota, anche se datata. Verifica la data nella panoramica.

Esempio con valori inventati. Con 500 € sul conto e 10 quote già possedute a un costo medio di 90 €, una quotazione di 100 € porta il totale a 1.500 €. Comprando altre 2 quote a 100 € con 1,50 € di commissioni, la liquidità scende a 298,50 € e i titoli valgono 1.200 €. La spesa è 1,50 €.

In **Patrimonio netto**, la liquidità del broker è in **Conti e carte**. Sotto, **Titoli inclusi nelle attività** mostra il valore dei soli titoli per portafoglio alla data selezionata. **Al costo** indica che manca una quotazione. Evita di aggiungere il totale del portafoglio come attività manuale.

## Bollo sul portafoglio titoli

In **Investimenti → Portafogli** crea o modifica il portafoglio e attiva **Bollo sul portafoglio titoli**. Puoi arrivarci anche da **Conti e carte → Tassi e costi → Bollo sui titoli**. Indica la decorrenza, l’aliquota annua e la periodicità trimestrale, semestrale o annuale. La proposta iniziale è 0,20% annuo con rendiconto annuale. Verifica le condizioni del broker.

Se il portafoglio era già attivo, lascia invariata la decorrenza e indica **Inizio del primo periodo di bollo**. Per esempio, con monitoraggio dal 28 dicembre e rendiconto annuale dal 1° gennaio, scegli **Intero periodo**. Se il broker rendiconta solo parte del periodo, inserisci il primo giorno effettivo. Puoi risalire fino all’inizio del trimestre, semestre o anno di decorrenza anche se il saldo iniziale è successivo. La modifica riguarda solo il primo bollo e lascia invariati i movimenti e il saldo iniziale. I profili esistenti senza questa data continuano a usare la decorrenza.

In **Conti e carte → Tassi e costi** la scheda del conto distingue il bollo sulla liquidità da quello di ciascun portafoglio collegato. Scegli **Gestisci portafogli** e la matita accanto al nome per modificare il profilo.

Alla fine di ogni periodo di calendario Cashflow usa il valore dei soli titoli del portafoglio, con l’ultima quotazione disponibile a quella data o il costo in assenza di prezzi. Applica l’aliquota in proporzione ai giorni di decorrenza nel periodo, su 365 o 366 giorni. Con 50.000 € in titoli al 31 dicembre e un anno intero allo 0,20%, l’addebito stimato è 100 €. Se hai 500 € sul conto collegato, restano 400 €. Il profilo di bollo del conto rimane indipendente.

In **Calendario** verifica che la liquidità basti. In **Scadenziario** apri **Calcolo del bollo** e, alla scadenza, usa **Abbina liquidazione** per collegare il movimento esistente o registrare l’addebito effettivo. La spesa in **Imposte** sostituisce la stima. Ogni portafoglio ha un solo profilo. Modificarlo o disattivarlo ricalcola anche le previsioni passate e conserva i movimenti registrati. I periodi consolidati restano protetti.

## Quanto resterebbe dopo la vendita dei titoli?

In **Patrimonio netto**, sotto i quattro totali, trovi **Patrimonio dopo la vendita dei titoli** quando hai posizioni aperte alla data selezionata. Il patrimonio netto principale continua a includere il valore dei titoli alla stessa data. La simulazione sottrae solo le imposte potenziali sulle posizioni ancora aperte. Le imposte effettivamente pagate sulle vendite sono già comprese nei saldi.

Apri **Calcolo per posizione** per controllare il portafoglio, lo strumento, la data della quotazione, il valore e il costo delle quote rimaste. CashFlow applica l’aliquota alla differenza positiva tra valore e costo, arrotonda al centesimo per posizione e somma gli importi. Ad esempio, con un patrimonio di 40.000 €, titoli del valore di 12.000 € acquistati a 10.000 € e aliquota del 26%, l’imposta stimata è 520 €. Dopo la vendita resterebbero 39.480 €.

- In **Investimenti → Strumenti** modifica **Aliquota sulle plusvalenze (%)** per ciascuno strumento. Il valore proposto è 26% anche per gli strumenti esistenti. Puoi indicare un’aliquota effettiva diversa, con due decimali, oppure zero. Verifica le condizioni applicabili con il broker. L’app usa le aliquote attualmente impostate anche se selezioni una data passata.
- La simulazione usa l’ultima quotazione disponibile entro la data scelta e segnala i prezzi più vecchi di cinque giorni. Se manca un prezzo, puoi controllare le singole stime disponibili. Il totale dopo la vendita resta nascosto finché tutti i titoli hanno un prezzo.
- Il costo medio registrato esclude commissioni e imposte e può differire dal costo fiscale. La simulazione non considera commissioni di vendita, compensazioni di perdite o regimi speciali automatici. Le attività manuali restano al loro valore registrato. Storico, budget, saldi previsti e periodi consolidati restano invariati.

## Prezzi automatici facoltativi

Configura sul server una chiave personale. I Compose inclusi inoltrano già queste variabili. Se usi un tuo stack, aggiungi sotto `services.cashflow.environment` la sola riga del servizio scelto e ricrea il container.

```yaml
TWELVE_DATA_API_KEY: "${TWELVE_DATA_API_KEY:-}"
EODHD_API_TOKEN: "${EODHD_API_TOKEN:-}"
```

1. In **Strumenti** apri o crea lo strumento. Indica l’ISIN, il ticker e il mercato di acquisto riportati dal broker. Scegli [EODHD](https://eodhd.com/financial-apis/search-api-for-stocks-etfs-mutual-funds) o [Twelve Data](https://twelvedata.com/docs/asset-catalogs/etf-list) in **Fonte quotazioni**.
2. Premi **Cerca quotazioni disponibili**. Cashflow cerca per ISIN e propone le sedi in euro, con il mercato di acquisto per primo quando disponibile. Scegli la **Sede di quotazione**. Per esempio, per SWDA acquistato a Milano puoi selezionare IWDA.AS ad Amsterdam se compare tra i risultati per lo stesso ISIN. Le chiusure possono differire. Il ticker, il mercato e i prezzi delle operazioni rimangono quelli del broker.
3. Premi **Testa quotazione** e controlla data e prezzo. Il test verifica che il piano dia accesso a una chiusura. Se fallisce, puoi provare un’altra sede o scegliere **Manuale**. Ripeti il test se cambi ISIN, ticker, mercato, fornitore o sede.
4. Premi **Salva**. Ricerca e test lasciano invariati storico, budget, liquidità e patrimonio. In **Quotazioni** puoi ripetere il test oppure registrare le chiusure con **Aggiorna ora** per tutti gli strumenti. I prezzi importati aggiornano il valore dei titoli dalle rispettive date. La panoramica mostra la fonte di ciascuna nuova chiusura.

La ricerca e il test usano al massimo una chiamata ciascuno. Il salvataggio non consuma chiamate. Il server conserva i risultati in memoria per 15 minuti e riutilizza le chiusure anche per l’aggiornamento della stessa seduta. Una ricerca scaduta va ripetuta prima di testare la sede.

Dopo il test, un aggiornamento ordinario richiede una chiamata per strumento. Ogni 30 giorni Cashflow verifica di nuovo la sede per ISIN prima di importare prezzi, con una chiamata aggiuntiva. Se la sede manca, l’aggiornamento si ferma per quello strumento. La scelta di un’altra sede è sempre esplicita. Le configurazioni precedenti mantengono i controlli originari fino alla scelta di una sede in **Strumenti**. Per queste configurazioni Twelve Data richiede una chiamata ed EODHD fino a due.

La quota locale comprende i tentativi inviati da questo server, anche se falliti. Il contatore sopravvive al riavvio e riparte a mezzanotte UTC. Le richieste di altri servizi che usano la stessa chiave possono ridurre la disponibilità effettiva. Cashflow tiene da parte le chiamate per il passaggio delle 22 quando ricade nella stessa giornata UTC. Se mancano chiamate per completare uno strumento, evita di iniziare. Per il limite al minuto, il ciclo automatico riprende gli strumenti rimasti al passaggio successivo.

I valori iniziali seguono i piani gratuiti. Se il tuo piano è diverso, configura sul server i relativi limiti interi positivi e ricrea il container.

| Fornitore | Chiamate al giorno | Chiamate in 60 secondi |
| --- | --- | --- |
| [EODHD](https://eodhd.com/pricing) | `EODHD_DAILY_LIMIT` = 20 | `EODHD_MINUTE_LIMIT` = 20 |
| [Twelve Data](https://twelvedata.com/pricing) | `TWELVE_DATA_DAILY_LIMIT` = 800 | `TWELVE_DATA_MINUTE_LIMIT` = 8 |

La disponibilità dipende dal catalogo e dall’abbonamento. La presenza in catalogo da sola non garantisce accesso API gratuito. Puoi lasciare la fonte manuale. Non sono necessarie credenziali Directa.

Il server prova all’avvio e alle 22 ora italiana, con recupero degli ultimi 364 giorni. Prima delle 22 considera solo le sedute fino a ieri. Salva il prezzo di chiusura non rettificato, salta date già presenti e mesi protetti. Per correggere una quotazione esistente intervieni manualmente. In caso di errore conserva i dati locali. Una scheda aperta prima dell’aggiornamento potrebbe dover essere ricaricata. La demo usa prezzi simulati.

Il provider riceve la chiave, gli identificativi necessari dello strumento e il periodo richiesto. Saldi, eseguiti e quantità rimangono locali. Il backup JSON comprende i prezzi e le operazioni. Le chiavi rimangono sul server.

## Operazioni, importazione e piani

Usa **Operazioni → Importa CSV** per acquisti e vendite. Prepara un CSV UTF-8 con intestazioni e una riga per eseguito. Esempio adattabile tramite la mappatura delle colonne.

```csv
Data;Operazione;ISIN;Quantità;Prezzo;Commissioni;Imposte;Divisa
10/02/2026;Acquisto;IE00B4L5Y983;2;100,00;1,50;0,00;EUR
```

Crea prima gli strumenti. Per operazioni nello stesso giorno mantieni l’ordine di esecuzione. Verifica in anteprima i possibili duplicati con stesso portafoglio, strumento, giorno, tipo, quantità e prezzo. Evita di importare acquisti già compresi nella posizione iniziale o di registrare gli stessi addebiti anche come spese bancarie. Il CSV dei movimenti di cassa non sostituisce il backup.

Ogni PAC prevede un importo mensile su uno strumento più le commissioni stimate. Per più ETF crea una regola per ciascuno. La rata compare nel calendario e nelle previsioni. Confermala con prezzo, quantità e data effettivi oppure saltala. Scegli un solo metodo per registrare lo stesso eseguito, conferma o importazione. Se importi un acquisto, puoi abbinarlo esplicitamente a una rata dello stesso portafoglio e strumento entro quattro giorni dalla data prevista. Le rate abbinate lasciano il posto agli eseguiti. Per un acquisto importato senza abbinamento salta la rata corrispondente se la sostituisce. Consulta la [guida alla riconciliazione](riconciliazione.md). Cashflow non invia ordini.

## Come leggere i risultati

Il prezzo medio di carico esclude commissioni e imposte, mostrate separatamente. Una vendita parziale scarica il costo medio proporzionale. Un trasferimento di titoli lo conserva. Il capitale comprato o venduto modifica il conto senza consumare budget. I dividendi lordi generano entrate, commissioni e imposte registrate generano spese. Per SWDA ad accumulazione evita di registrare come incasso le distribuzioni interne al fondo.

La dashboard confronta risparmio e risultato lordo dei titoli, includendo il realizzato e la variazione del latente. Performance aggrega i portafogli. Considera gli acquisti a inizio giornata e le vendite, i dividendi e i costi a fine giornata. Il rendimento ponderato nel tempo (TWR) neutralizza gli apporti. Il rendimento annualizzato (XIRR) tiene conto delle date e richiede almeno 365 giorni di flussi idonei. Per il massimo calo servono prezzi almeno settimanali. Un trattino segnala dati insufficienti. Il confronto usa la variazione di prezzo di un secondo strumento in EUR, senza dividendi.

Il ribilanciamento simula un versamento in base agli obiettivi per classe. Le percentuali si azzerano uscendo dalla pagina. Fiscalità automatica, conversioni valutarie e rettifiche automatiche per frazionamenti restano escluse.
