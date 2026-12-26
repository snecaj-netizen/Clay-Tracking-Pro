import { PrivacyPolicyData } from './privacyPolicy';

export type TermsOfServiceData = PrivacyPolicyData;

export const DEFAULT_TERMS_MARKDOWN = `## 1. Oggetto e natura del servizio

**Clay Performance** (https://www.clayperformance.it) è una piattaforma digitale indipendente dedicata ai tiratori a volo e alle società sportive per la consultazione di calendari gare, risultati, statistiche personali e strumenti di gestione associativa.

La piattaforma **non è affiliata, gestita né patrocinata da federazioni sportive** e non sostituisce gli organi, i regolamenti o i portali ufficiali di gara.

- **Gestore / Titolare:** Stefano Necaj
- **Qualifica:** Privato (persona fisica)
- **Email di contatto:** [info@clayperformance.it](mailto:info@clayperformance.it)

---

## 2. Registrazione, attivazione e sicurezza dell'account

Per utilizzare le aree riservate è necessario registrare o attivare un account fornendo dati veritieri e aggiornati. L'utente è responsabile della custodia delle proprie credenziali di accesso e di tutte le attività svolte tramite il proprio account.

In caso di sospetto accesso non autorizzato è necessario avvisare tempestivamente il gestore scrivendo a [info@clayperformance.it](mailto:info@clayperformance.it).

---

## 3. Dati, classifiche e contenuti caricati da utenti e società

Le società sportive, gli amministratori e gli utenti possono inserire informazioni relative a gare, elenchi iscritti, punteggi, classifiche, foto profilo, loghi e note personali.

- Chi carica o pubblica dati e contenuti dichiara di disporre delle necessarie autorizzazioni (incluse le basi giuridiche per il trattamento dei dati di terzi e i diritti d'uso su loghi o immagini).
- In caso di discrepanze tra i risultati riportati su Clay Performance e i referti ufficiali di gara, **fanno sempre fede esclusivamente i documenti ufficiali** redatti dagli organizzatori e dalle giurie competenti.

---

## 4. Funzionalità opzionali di analisi e AI Coach

Le statistiche avanzate, le medie e gli eventuali suggerimenti generati tramite funzionalità di intelligenza artificiale (**AI Coach**) hanno scopo puramente informativo e di supporto all'allenamento personale. Non costituiscono pareri medici, professionali o certificazioni tecniche ufficiali.

---

## 5. Uso consentito e comportamenti vietati

L'utente si impegna a utilizzare la piattaforma in modo lecito e rispettoso. È vietato:

- inserire dati falsi, offensivi, diffamatori o lesivi di diritti di terzi;
- tentare di accedere ad account, dati o sezioni non autorizzati;
- compromettere la sicurezza, la stabilità o il funzionamento tecnico del sito o delle API;
- estrarre in modo massivo e automatizzato i contenuti senza autorizzazione.

---

## 6. Disponibilità del servizio e limitazione di responsabilità

**Clay Performance** è fornito nello stato di fatto in cui si trova ("*as is*"). Il gestore si impegna a mantenere il servizio efficiente e sicuro, ma non garantisce l'assenza assoluta di interruzioni, manutenzioni straordinarie o errori materiali.

Nei limiti consentiti dalla legge, il gestore non risponde di eventuali danni indiretti derivanti da interruzioni tecniche, errori nei dati inseriti da terzi o uso improprio della piattaforma.

---

## 7. Proprietà intellettuale

La grafica, il codice, la struttura dell'interfaccia e il nome **Clay Performance** sono protetti dalle norme vigenti in materia di proprietà intellettuale. Eventuali marchi, denominazioni e loghi di società o produttori citati restano di esclusiva proprietà dei rispettivi titolari.

---

## 8. Sospensione, cancellazione e modifiche

Il gestore può sospendere o rimuovere account che violino i presenti Termini o compromettano la sicurezza della piattaforma.

L'utente può chiedere in qualsiasi momento la cancellazione del proprio account e dei relativi dati scrivendo a [info@clayperformance.it](mailto:info@clayperformance.it).

I presenti Termini possono essere aggiornati nel tempo; la data dell'ultima revisione è sempre indicata in alto nella pagina.

---

## 9. Legge applicabile e contatti

I presenti Termini sono regolati dalla legge italiana, fatti salvi gli eventuali diritti inderogabili del consumatore previsti dalla normativa vigente.

Per domande o segnalazioni: **[info@clayperformance.it](mailto:info@clayperformance.it)**.`;

export const DEFAULT_TERMS_OF_SERVICE: TermsOfServiceData = {
  title: "Termini e Condizioni d'uso",
  subtitle: 'Regole di utilizzo della piattaforma indipendente Clay Performance',
  lastUpdated: '26/12/2026',
  controllerName: 'Stefano Necaj',
  controllerType: 'Privato (persona fisica)',
  controllerEmail: 'info@clayperformance.it',
  controllerAddress: '',
  markdownContent: DEFAULT_TERMS_MARKDOWN,
};

export function normalizeTermsOfService(raw: any): TermsOfServiceData {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_TERMS_OF_SERVICE };
  }
  return {
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : DEFAULT_TERMS_OF_SERVICE.title,
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : DEFAULT_TERMS_OF_SERVICE.subtitle,
    lastUpdated: typeof raw.lastUpdated === 'string' && raw.lastUpdated.trim() ? raw.lastUpdated.trim() : DEFAULT_TERMS_OF_SERVICE.lastUpdated,
    controllerName: typeof raw.controllerName === 'string' && raw.controllerName.trim() ? raw.controllerName.trim() : DEFAULT_TERMS_OF_SERVICE.controllerName,
    controllerType: typeof raw.controllerType === 'string' && raw.controllerType.trim() ? raw.controllerType.trim() : DEFAULT_TERMS_OF_SERVICE.controllerType,
    controllerEmail: typeof raw.controllerEmail === 'string' && raw.controllerEmail.trim() ? raw.controllerEmail.trim() : DEFAULT_TERMS_OF_SERVICE.controllerEmail,
    controllerAddress: typeof raw.controllerAddress === 'string' ? raw.controllerAddress : '',
    markdownContent:
      typeof raw.markdownContent === 'string' && raw.markdownContent.trim()
        ? raw.markdownContent
        : DEFAULT_TERMS_OF_SERVICE.markdownContent,
  };
}
