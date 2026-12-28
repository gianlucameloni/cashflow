# Cashflow

Cashflow è un’applicazione personale per analizzare lo storico delle spese, pianificare il budget, prevedere la liquidità e seguire il patrimonio netto. Una sola istanza, in italiano e in euro. Non servono servizi cloud né credenziali bancarie.

## Avvio

Per Unraid o Portainer con Caddy usa lo [stack dedicato](compose.unraid.yaml) e la [guida HTTPS locale](docs/guide/unraid.md). Il processo applicativo usa di default UID 99, GID 100 e UMASK 002.

Con Docker Compose v2, dalla cartella del progetto:

```sh
docker compose up -d --build
```

Apri [Cashflow](http://localhost:8080). La demo usa dati inventati e perde le modifiche quando esci o ricarichi la pagina. L’archivio reale parte vuoto.

Per utilizzare il canale Edge già pubblicato su GHCR:

```sh
CASHFLOW_TAG=edge docker compose up -d --pull always --no-build
```

Dopo la prima release puoi sostituire `edge` con `stable` oppure fissare la versione. Se il pacchetto è privato serve accesso in lettura su GHCR. Puoi cambiare porta impostando `CASHFLOW_PORT`. I [dettagli di distribuzione](docs/guide/development.md) includono CI, canali, verifiche e rilascio manuale.

## Prima configurazione

Puoi partire da **Situazione iniziale** per impostare insieme saldi, carte, vincoli preesistenti, interessi, patrimonio e ricorrenze. In **Periodi** puoi consolidare i mesi verificati. La [guida alla situazione iniziale](docs/guide/situazione-iniziale.md) spiega come evitare duplicati, applicare variazioni con decorrenza e riaprire lo storico.

1. In **Conti** crea un conto con il saldo all’inizio della giornata indicata. Scegli una data precedente al primo acquisto da importare. Se usi il saldo di oggi, evita di inserire di nuovo le operazioni già incluse.
2. In **Carte di credito** scegli conto, data iniziale, chiusura e pagamento. Gli acquisti del giorno di chiusura fanno parte dell’estratto. Se il giorno di pagamento è uguale o precedente alla chiusura, l’addebito avviene nel mese successivo. Un giorno mancante diventa l’ultimo del mese.
3. In **Categorie e regole** associa una parte della descrizione a esercente e categoria. In **Movimenti → Importa** puoi importare CSV anche con intestazioni personalizzate. Associa le colonne e controlla i possibili duplicati prima di confermare. Seleziona un altro conto per i giroconti rilevati. Evita di importare come spesa l’addebito dell’estratto conto già generato da Cashflow.
4. Registra le spese, gli accrediti e le ricorrenze. Un movimento confermato ricorrente entra nel consuntivo alla sua data. Un movimento previsto rimane fuori dal consuntivo finché non viene confermato. Puoi cambiare solo un’occorrenza o l’intera serie.
5. In **Calendario** seleziona un giorno per leggere il saldo di ciascun conto dopo gli addebiti. In **Previsioni** simula una spesa anche a credito. Le proiezioni includono le operazioni previste ancora aperte e non interrogano le banche.

## Controlli e pianificazione

- **[Fondi virtuali e liquidità investibile](docs/guide/fondi.md)** per separare i risparmi destinati a uno scopo e verificare quanto rimane dopo gli impegni.
- **[Contabilizzazione](docs/guide/contabilizzazione.md)** per distinguere il saldo dalla disponibilità, impostare i tempi di attesa e correggere una data automatica.
- **[Riconciliazione](docs/guide/riconciliazione.md)** per controllare i saldi e abbinare i CSV a operazioni, giroconti, carte e PAC.
- **[Centro notifiche](docs/guide/notifiche.md)** per avvisi e riepiloghi locali. Gli invii a ntfy, Telegram e webhook sono facoltativi e disattivati inizialmente.
- **[Manutenzione](docs/guide/manutenzione.md)** per recuperare elementi cancellati, ripristinare copie, controllare l’archivio e leggere la versione Docker. Prima del passaggio a SQLite schema 2 conserva il backup e una copia del volume.

Il menu raccoglie le pagine in 10 sezioni. Le pagine di una sezione sono schede in alto, oppure un elenco sul telefono se sono più di tre. La campanella apre gli avvisi. La stella accanto al titolo salva la pagina tra i preferiti. Dal menu puoi richiudere i gruppi e cercare pagine, strumenti o operazioni con Ctrl+K o ⌘K. Nella ricerca scorri i risultati con le frecce e apri con Invio. Puoi anche avviare un nuovo movimento o cambiare tema e privacy. In Dashboard scegli **Personalizza** per selezionare le sezioni. Queste preferenze restano nel browser.

## Leggere i risultati

In **Rendimenti** puoi configurare tassi e costi, gestire vincoli, riconciliare gli interessi e simulare la liquidità vincolabile. Vedi la [guida ai rendimenti](docs/guide/rendimenti.md) per esempi, convenzioni di calcolo e limiti delle stime.

- **Indicatori** mostra dodici mesi di consuntivi, il risparmio, il costo giornaliero, la concentrazione delle entrate, il grafico dei flussi con gli ETF e il patrimonio a prezzi costanti con inflazione ipotetica. La variazione dei costi fissi confronta gli importi medi di voci ricorrenti comuni ai due periodi mantenendo le frequenze precedenti. Il risultato può includere cambiamenti dei consumi.
- **Report** ed **Esercenti** mostrano i movimenti confermati fino a oggi. Confronta periodi, apri i dettagli dei grafici e salva i filtri. I periodi salvati hanno date fisse.
- **Budget** considera l’acquisto alla data di spesa. Il pagamento della carta riduce la liquidità bancaria e il debito. Non genera una seconda spesa. Gli estratti sono considerati saldati alla scadenza salvo correzione manuale. Un saldo a credito è trattato come accredito alla scadenza.
- **Patrimonio** somma saldi, titoli e valori manuali e sottrae i debiti. Una [simulazione separata](docs/guide/investimenti.md#quanto-resterebbe-dopo-la-vendita-dei-titoli) stima il patrimonio dopo le imposte in caso di vendita dei titoli. Le valutazioni sono di fine giornata. Per una rata puoi collegare la quota capitale a una passività esistente e classificare gli interessi come spesa. Inserisci il valore iniziale del debito prima della prima rata. Le quote successive aggiornano il capitale fino alla prossima valutazione. Le attività manuali si possono sostituire con posizioni in titoli.
- **[Investimenti](docs/guide/investimenti.md)** gestisce portafogli ETF in euro, quotazioni giornaliere facoltative, acquisti e vendite, PAC, dividendi, importazione CSV, performance e simulazione del ribilanciamento.
- I **giroconti** hanno due contropartite collegate. Le rettifiche di riconciliazione modificano i saldi senza creare spese o ricavi. Le categorie gerarchiche usano il separatore ` / `, ad esempio `Casa / Mutuo`.

## Dati e sicurezza

Compose pubblica il servizio solo su 127.0.0.1. **Non c’è autenticazione**. Chi raggiunge il servizio può leggere e modificare l’intero archivio. Mantieni l’accesso locale. Il pulsante privacy maschera visivamente gli importi. Il database SQLite e i backup non sono cifrati dall’applicazione.

Il volume `cashflow-data` contiene `/data/cashflow.sqlite`. `docker compose down` conserva il volume. L’opzione `-v` lo elimina. Fai un backup JSON prima degli aggiornamenti e prova il ripristino in una seconda istanza isolata. Il ripristino sostituisce l’archivio. Il CSV serve per analisi esterne e non comprende tutti i dati. Il server salva l’archivio come documento versionato, con un limite di 32 MiB per richiesta. In caso di conflitto fra schede, ricarica prima di ripetere la modifica.

## Sviluppo

React, TypeScript, Vite, Tailwind CSS, Radix Dialog, Lucide, ECharts, Fastify, Zod, Drizzle e SQLite. Leggi la [guida di sviluppo](docs/guide/development.md), i [principi del prodotto](docs/PRODUCT.md), le [convenzioni UI](docs/UI.md) e le [note sui file adattati da FlacFlow](docs/licenses/README.md).
