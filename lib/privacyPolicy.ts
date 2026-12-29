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

export const DEFAULT_PRIVACY_MARKDOWN_EN = `## 1. Data Controller and Contact Details

The Data Controller for personal data collected through the **Clay Performance** website (https://www.clayperformance.it) is:

- **Controller:** Stefano Necaj
- **Status:** Private individual
- **Contact email:** [info@clayperformance.it](mailto:info@clayperformance.it)

For any request regarding the management of your personal data or to exercise your rights under the GDPR, you may write at any time to the email address above.

---

## 2. Categories of Personal Data Processed

Depending on the features used, the platform may process the following categories of data:

- **Identity and account data:** first name, last name, email address, login credentials (password stored securely in encrypted hashed form), user role, and date of birth (where required to verify/activate the sports profile).
- **Sports and club data:** affiliated clay target shooting club, shooter code, discipline, category/qualification, competition registrations, teams, scores, results, and personal statistics.
- **User-uploaded content:** optional profile photo, club or sponsor logos, and personal notes on competitions, training sessions, or cartridges.
- **Technical and session data:** essential authentication cookies, IP address in server security logs, and display preferences (light/dark theme, language) saved on the device.
- **Push notifications (optional):** if you explicitly allow browser notifications, the technical push subscription tokens required to deliver your selected alerts are stored.
- **Contact / club activation requests:** data voluntarily submitted through the dedicated forms.

The platform is not intended for the intentional collection of health data or special categories of data pursuant to Art. 9 GDPR.

---

## 3. Purposes of Processing and Legal Bases

Personal data is processed in compliance with Regulation (EU) 2016/679 (GDPR) exclusively for the following purposes:

- **Service delivery and account management** (registration, login, personal profile, competition/training history, cartridge inventory, registrations): *performance of a contract or pre-contractual measures* (Art. 6(1)(b) GDPR).
- **Management of standings, competitions, and live results portal:** *performance of the requested service and legitimate sports/organizational interest* (Art. 6(1)(b) and (f) GDPR).
- **Service communications** (email verification, account approval, competition reminders, and notifications enabled by the user): *performance of the service and/or explicit consent for push notifications* (Art. 6(1)(a) and (b) GDPR).
- **IT security and abuse prevention** (access control, rate limiting, session protection): *legitimate interest of the Controller* (Art. 6(1)(f) GDPR).
- **Compliance with legal obligations or requests from competent authorities:** *legal obligation* (Art. 6(1)(c) GDPR).

---

## 4. Processing Methods, Retention, and Security

Processing is carried out using electronic and digital tools, adopting appropriate technical and organizational measures to prevent unauthorized access, loss, or alteration of data (HTTPS encrypted connections, hashed passwords, protected session cookies, and role-based access controls).

Data is retained only for as long as strictly necessary for the purposes for which it was collected:

- account data and sports history are retained while the profile remains active or until deletion is requested;
- contact data and activation requests are kept for the time needed to handle the request;
- technical security logs are kept for the limited period required for technical monitoring.

---

## 5. Recipients and Technical Providers

Data is **never sold or disclosed to third parties for advertising purposes**. For the technical operation of the service, external providers acting as data processors or authorized persons may be used:

- **Hosting and database services** to deliver the web app and store data securely;
- **Email service (SMTP)** to send automated registration, activation, and reminder communications;
- **Map and web font services** to display shooting range locations and interface typography;
- **Optional AI analysis services**, only when the user voluntarily enables the dedicated features.

Some technical providers may process data outside the European Economic Area in compliance with GDPR safeguards (e.g., Standard Contractual Clauses or adequacy decisions).

---

## 6. Cookies and Local Storage

**Clay Performance** uses **strictly essential technical cookies only** (to keep the login session active and secure) and browser local storage (\`localStorage\`) to remember interface preferences (such as theme and language).

No advertising profiling cookies or third-party marketing tracking systems are used.

---

## 7. Data Subject Rights

Under Articles 15–22 of the GDPR, you have the right to:

- obtain confirmation as to whether your data is being processed and receive a copy (**right of access**);
- request **rectification** or updating of inaccurate data;
- request **erasure** of your personal data where permitted by law;
- obtain **restriction** of processing or **object** to processing on legitimate grounds;
- receive the data provided in a structured format (**data portability**);
- withdraw any consent previously given at any time (for example, by disabling push notifications);
- lodge a complaint with the **Italian Data Protection Authority (Garante per la protezione dei dati personali)** (https://www.garanteprivacy.it).

To exercise your rights, write to **[info@clayperformance.it](mailto:info@clayperformance.it)**.

---

## 8. Independent Platform and Updates

**Clay Performance** is an independent digital platform and is not affiliated with or endorsed by any sports federation.

This policy may be updated over time following regulatory or technical changes to the service. The date of the latest update is always displayed at the top of the page.`;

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

export const DEFAULT_PRIVACY_POLICY_EN: PrivacyPolicyData = {
  title: 'Privacy Policy',
  subtitle: 'Information on the processing of personal data pursuant to Art. 13 of Regulation (EU) 2016/679 (GDPR)',
  lastUpdated: '26/12/2026',
  controllerName: 'Stefano Necaj',
  controllerType: 'Private individual',
  controllerEmail: 'info@clayperformance.it',
  controllerAddress: '',
  markdownContent: DEFAULT_PRIVACY_MARKDOWN_EN,
};

export function normalizePrivacyPolicy(raw: any, language: 'it' | 'en' = 'it'): PrivacyPolicyData {
  const isEn = language === 'en';
  const defaults = isEn ? DEFAULT_PRIVACY_POLICY_EN : DEFAULT_PRIVACY_POLICY;
  if (!raw || typeof raw !== 'object') {
    return { ...defaults };
  }
  const enOverride = isEn && raw.en && typeof raw.en === 'object' ? raw.en : null;
  const rawControllerType = typeof raw.controllerType === 'string' && raw.controllerType.trim() ? raw.controllerType.trim() : '';
  const controllerType = isEn
    ? typeof enOverride?.controllerType === 'string' && enOverride.controllerType.trim()
      ? enOverride.controllerType.trim()
      : !rawControllerType || rawControllerType === DEFAULT_PRIVACY_POLICY.controllerType
        ? DEFAULT_PRIVACY_POLICY_EN.controllerType
        : rawControllerType
    : rawControllerType || DEFAULT_PRIVACY_POLICY.controllerType;

  return {
    title: isEn
      ? typeof enOverride?.title === 'string' && enOverride.title.trim()
        ? enOverride.title.trim()
        : DEFAULT_PRIVACY_POLICY_EN.title
      : typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim()
        : DEFAULT_PRIVACY_POLICY.title,
    subtitle: isEn
      ? typeof enOverride?.subtitle === 'string'
        ? enOverride.subtitle
        : DEFAULT_PRIVACY_POLICY_EN.subtitle
      : typeof raw.subtitle === 'string'
        ? raw.subtitle
        : DEFAULT_PRIVACY_POLICY.subtitle,
    lastUpdated: typeof raw.lastUpdated === 'string' && raw.lastUpdated.trim() ? raw.lastUpdated.trim() : defaults.lastUpdated,
    controllerName: typeof raw.controllerName === 'string' && raw.controllerName.trim() ? raw.controllerName.trim() : defaults.controllerName,
    controllerType,
    controllerEmail: typeof raw.controllerEmail === 'string' && raw.controllerEmail.trim() ? raw.controllerEmail.trim() : defaults.controllerEmail,
    controllerAddress: typeof raw.controllerAddress === 'string' ? raw.controllerAddress : '',
    markdownContent: isEn
      ? typeof enOverride?.markdownContent === 'string' && enOverride.markdownContent.trim()
        ? enOverride.markdownContent
        : DEFAULT_PRIVACY_POLICY_EN.markdownContent
      : typeof raw.markdownContent === 'string' && raw.markdownContent.trim()
        ? raw.markdownContent
        : DEFAULT_PRIVACY_POLICY.markdownContent,
  };
}

