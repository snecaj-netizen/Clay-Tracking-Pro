export interface PrivacyPolicyData {
  title: string;
  subtitle: string;
  lastUpdated: string;
  controllerName: string;
  controllerType: string;
  controllerEmail: string;
  controllerAddress: string;
  markdownContent: string;
}

export const DEFAULT_PRIVACY_MARKDOWN = `## 1. Titolare del trattamento e contatti

Il Titolare del trattamento dei dati personali raccolti tramite il sito web **Clay Performance** (https://www.clayperformance.it) è:

- **Titolare:** Stefano Necaj
- **Qualifica:** Privato (persona fisica)
- **Email di contatto:** [info@clayperformance.it](mailto:info@clayperformance.it)

Per qualsiasi richiesta relativa alla gestione dei tuoi dati personali o per esercitare i diritti previsti dal GDPR, puoi scrivere in qualsiasi momento all'indirizzo email indicato sopra.

---

## 2. Tipologie di dati personali trattati

A seconda delle funzionalità utilizzate, la piattaforma può trattare le seguenti categorie di dati:

- **Dati anagrafici e di account:** nome, cognome, indirizzo email, credenziali di accesso (password salvata in forma cifrata tramite hashing), ruolo utente, data di nascita (ove richiesta per la verifica/attivazione del profilo sportivo).
- **Dati sportivi e associativi:** società di tiro a volo di appartenenza, codice tiratore, disciplina, categoria/qualifica, iscrizioni alle gare, squadre, punteggi, risultati e statistiche personali.
- **Contenuti caricati dagli utenti:** eventuale foto profilo, loghi di società o sponsor, note personali su gare, allenamenti o cartucce.
- **Dati tecnici e di sessione:** cookie tecnici di autenticazione, indirizzo IP nei log di sicurezza del server, preferenze di visualizzazione (tema chiaro/scuro, lingua) salvate sul dispositivo.
- **Notifiche push (facoltative):** se autorizzi espressamente le notifiche dal browser, vengono memorizzati i token tecnici di sottoscrizione push necessari per recapitare gli avvisi scelti.
- **Richieste di contatto / attivazione società:** dati inviati volontariamente tramite i moduli dedicati.

La piattaforma non è destinata alla raccolta intenzionale di dati sanitari o categorie particolari di dati ai sensi dell'art. 9 GDPR.

---

## 3. Finalità del trattamento e basi giuridiche

I dati sono trattati nel rispetto del Regolamento (UE) 2016/679 (GDPR) esclusivamente per le seguenti finalità:

- **Erogazione del servizio e gestione dell'account** (registrazione, login, profilo personale, storico gare/allenamenti, magazzino cartucce, iscrizioni): *esecuzione di un contratto o misure precontrattuali* (art. 6, par. 1, lett. b GDPR).
- **Gestione delle classifiche, gare e portale risultati live:** *esecuzione del servizio richiesto e legittimo interesse sportivo/organizzativo* (art. 6, par. 1, lett. b e f GDPR).
- **Comunicazioni di servizio** (verifica email, approvazione account, promemoria gare e notifiche attivate dall'utente): *esecuzione del servizio e/o consenso espresso per le notifiche push* (art. 6, par. 1, lett. a e b GDPR).
- **Sicurezza informatica e prevenzione abusi** (controllo accessi, rate limiting, protezione delle sessioni): *legittimo interesse del Titolare* (art. 6, par. 1, lett. f GDPR).
- **Adempimento di obblighi di legge o richieste delle autorità competenti:** *obbligo legale* (art. 6, par. 1, lett. c GDPR).

---

## 4. Modalità del trattamento, conservazione e sicurezza

Il trattamento avviene con strumenti informatici e telematici, adottando misure tecniche e organizzative adeguate per prevenire accessi non autorizzati, perdita o alterazione dei dati (connessioni cifrate HTTPS, password cifrate, cookie di sessione protetti, controlli dei permessi per ruolo).

I dati vengono conservati per il tempo strettamente necessario alle finalità per cui sono stati raccolti:

- i dati dell'account e lo storico sportivo sono conservati finché il profilo resta attivo o fino a richiesta di cancellazione;
- i dati di contatto e le richieste di attivazione per il tempo necessario a gestire la richiesta;
- i log tecnici di sicurezza per il periodo limitato necessario al monitoraggio tecnico.

---

## 5. Destinatari e fornitori tecnici

I dati **non vengono venduti né ceduti a terzi per finalità pubblicitarie**. Per il funzionamento tecnico del servizio possono essere utilizzati fornitori esterni che operano come responsabili o soggetti autorizzati al trattamento:

- **Servizi di hosting e database** per l'erogazione della web app e la memorizzazione sicura dei dati;
- **Servizio email (SMTP)** per l'invio delle comunicazioni automatiche di registrazione, attivazione e promemoria;
- **Servizi di mappe e font web** per visualizzare le sedi dei campi di tiro e la grafica dell'interfaccia;
- **Eventuali servizi di analisi AI**, solo quando l'utente attiva volontariamente le funzionalità dedicate.

Alcuni fornitori tecnici possono trattare dati al di fuori dello Spazio Economico Europeo nel rispetto delle garanzie previste dal GDPR (es. Clausole Contrattuali Standard o decisioni di adeguatezza).

---

## 6. Cookie e archiviazioni locali

**Clay Performance** utilizza **esclusivamente cookie tecnici essenziali** (per mantenere attiva e sicura la sessione di accesso) e memoria locale del browser (\`localStorage\`) per salvare le preferenze dell'interfaccia (come tema e lingua).

Non vengono utilizzati cookie di profilazione pubblicitaria né sistemi di tracciamento marketing di terze parti.

---

## 7. Diritti dell'interessato

In qualità di interessato, ai sensi degli artt. 15–22 del GDPR hai il diritto di:

- ottenere conferma dell'esistenza dei tuoi dati e riceverne copia (**diritto di accesso**);
- richiedere la **rettifica** o l'aggiornamento di dati inesatti;
- richiedere la **cancellazione** dei tuoi dati personali nei casi previsti dalla legge;
- ottenere la **limitazione** del trattamento o **opporti** allo stesso per motivi legittimi;
- ricevere i dati forniti in formato strutturato (**portabilità**);
- revocare in qualsiasi momento il consenso eventualmente prestato (ad esempio disattivando le notifiche push);
- proporre reclamo al **Garante per la protezione dei dati personali** (https://www.garanteprivacy.it).

Per esercitare i tuoi diritti scrivi a **[info@clayperformance.it](mailto:info@clayperformance.it)**.

---

## 8. Piattaforma indipendente e aggiornamenti

**Clay Performance** è una piattaforma digitale indipendente, non affiliata né patrocinata da federazioni sportive.

La presente informativa può essere aggiornata nel tempo in caso di evoluzioni normative o tecniche del servizio. La data dell'ultimo aggiornamento è sempre indicata in alto nella pagina.`;

export const DEFAULT_PRIVACY_POLICY: PrivacyPolicyData = {
  title: 'Informativa Privacy',
  subtitle: 'Informativa sul trattamento dei dati personali ai sensi dell’art. 13 del Regolamento (UE) 2016/679 (GDPR)',
  lastUpdated: '26/12/2026',
  controllerName: 'Stefano Necaj',
  controllerType: 'Privato (persona fisica)',
  controllerEmail: 'info@clayperformance.it',
  controllerAddress: '',
  markdownContent: DEFAULT_PRIVACY_MARKDOWN,
};

export function normalizePrivacyPolicy(raw: any): PrivacyPolicyData {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PRIVACY_POLICY };
  }
  return {
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : DEFAULT_PRIVACY_POLICY.title,
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : DEFAULT_PRIVACY_POLICY.subtitle,
    lastUpdated: typeof raw.lastUpdated === 'string' && raw.lastUpdated.trim() ? raw.lastUpdated.trim() : DEFAULT_PRIVACY_POLICY.lastUpdated,
    controllerName: typeof raw.controllerName === 'string' && raw.controllerName.trim() ? raw.controllerName.trim() : DEFAULT_PRIVACY_POLICY.controllerName,
    controllerType: typeof raw.controllerType === 'string' && raw.controllerType.trim() ? raw.controllerType.trim() : DEFAULT_PRIVACY_POLICY.controllerType,
    controllerEmail: typeof raw.controllerEmail === 'string' && raw.controllerEmail.trim() ? raw.controllerEmail.trim() : DEFAULT_PRIVACY_POLICY.controllerEmail,
    controllerAddress: typeof raw.controllerAddress === 'string' ? raw.controllerAddress : '',
    markdownContent:
      typeof raw.markdownContent === 'string' && raw.markdownContent.trim()
        ? raw.markdownContent
        : DEFAULT_PRIVACY_POLICY.markdownContent,
  };
}
