# Unraid e Caddy sulla rete locale

Usa [compose.unraid.yaml](../../compose.unraid.yaml) come **stack autonomo** su Unraid o Portainer. Usa l’immagine Edge e la directory `/mnt/user/appdata/cashflow` sul NAS. Il [Compose di sviluppo](../../compose.yaml) conserva il volume Docker e la porta di loopback già in uso.

## Caddy in un container sullo stesso host

1. Scegli un nome DNS locale dedicato, ad esempio `cashflow.home.arpa`, e fallo risolvere verso l’indirizzo LAN di Caddy.
2. Usa una rete Docker condivisa solo con servizi fidati. Se Caddy è già collegato a una rete adatta, imposta `CADDY_NETWORK` sul suo nome. Per creare una nuova rete usa `docker network create caddy` e aggiungila anche allo stack di Caddy.
3. Copia il file Compose in una cartella dedicata e configura le variabili in Portainer o nel file `.env` accanto al Compose. Questi sono i valori predefiniti.

```dotenv
CADDY_NETWORK=caddy
CASHFLOW_HOST=cashflow.home.arpa
CASHFLOW_DATA=/mnt/user/appdata/cashflow
CASHFLOW_TAG=edge
PUID=99
PGID=100
UMASK=002
```

4. Avvia il servizio. Il file non richiede un checkout del codice.

```sh
docker compose -f compose.unraid.yaml config --quiet
docker compose -f compose.unraid.yaml up -d --pull always
```

5. Integra il blocco di [esempio](../../container/Caddyfile.example) nel Caddyfile esistente e ricarica Caddy. Sostituisci il nome con quello scelto al punto 1. Usa lo stesso nome in `CASHFLOW_HOST`, senza schema, porta o percorso.

```caddyfile
cashflow.home.arpa {
    tls internal
    reverse_proxy cashflow:3000
}
```

Apri `https://cashflow.home.arpa`. Con `tls internal` i dispositivi client devono considerare attendibile il certificato radice della CA locale di Caddy. Se usi già certificati per il dominio di casa, conserva la configurazione TLS esistente. Mantieni il valore originale di Host per consentire i salvataggi HTTPS. Cashflow usa un dominio dedicato alla radice del sito. Consulta le guide Caddy su [HTTPS locale](https://caddyserver.com/docs/automatic-https#local-https) e [reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

Cashflow non ha login. Chi raggiunge il servizio può modificare i dati. Limita l’accesso a Caddy alla rete fidata o configura l’autenticazione sul proxy. Lo stack non pubblica la porta HTTP sul NAS.

## Caddy sul sistema host

Se Caddy gira direttamente sullo stesso host, usa il Compose di sviluppo con `CASHFLOW_ALLOWED_HOSTS=cashflow.home.arpa` e `CASHFLOW_PORT=8081`. Usa `reverse_proxy 127.0.0.1:8081` nel blocco precedente. Per più nomi consentiti, separali con virgole. Il loopback è sempre ammesso.

## Permessi e migrazione

Il processo di avvio prepara `/data` e assegna al nuovo utente solo la directory e i file SQLite di Cashflow. Poi elimina i gruppi supplementari e avvia Node con UID 99 e GID 100, equivalenti a `nobody:users` su Unraid. I permessi esistenti restano invariati. La maschera si applica ai nuovi file. Con `user: "99:100"` esplicito, devi preparare tu i permessi perché il processo salta il cambio di proprietario.

Prima di aggiornare esporta un backup JSON. Se riusi lo stesso volume, il proprietario precedente 1000:1000 viene aggiornato al primo avvio. Per passare dal Mac al NAS, esporta il backup da **Impostazioni → Backup**, avvia lo stack sul NAS con una directory dedicata e ripristina il JSON. Il ripristino sostituisce i dati di destinazione. Non eseguire due istanze sullo stesso database.
