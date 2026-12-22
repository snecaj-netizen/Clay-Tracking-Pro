import QRCode from 'qrcode';

export interface PortalFlyerOptions {
  isPro?: boolean;
  sponsorName?: string | null;
}

export const generatePortalFlyer = async (
  societyName: string,
  portalUrl: string,
  lang: 'it' | 'en' = 'it',
  options?: PortalFlyerOptions
) => {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const isPro = Boolean(options?.isPro);
  const sponsorName = options?.sponsorName ? String(options.sponsorName).trim() : '';

  const texts = {
    it: {
      portal: "PORTALE RISULTATI ONLINE",
      proTag: "CIRCOLO UFFICIALE PRO",
      sponsorLabel: "SPONSOR UFFICIALE",
      scan: "Scansiona il QR Code per visualizzare",
      realtime: "i risultati e le classifiche in tempo reale",
      direct: "Link diretto:",
      footer: "Sviluppato da Clay Performance"
    },
    en: {
      portal: "ONLINE RESULTS PORTAL",
      proTag: "OFFICIAL PRO CLUB",
      sponsorLabel: "OFFICIAL SPONSOR",
      scan: "Scan the QR Code to view",
      realtime: "real-time results and rankings",
      direct: "Direct link:",
      footer: "Powered by Clay Performance"
    }
  }[lang];

  // Background color (White for printer-friendliness)
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, 210, 297, 'F');

  // Branding bar at top
  doc.setFillColor(15, 23, 42); // slate-950
  doc.rect(0, 0, 210, 40, 'F');

  // Decorative accent (gold/amber for PRO, orange for standard)
  if (isPro) {
    doc.setFillColor(245, 158, 11); // amber-500
  } else {
    doc.setFillColor(234, 88, 12); // orange-600
  }
  doc.rect(0, 38, 210, 2.5, 'F');

  // Logo
  const logoUrl = "https://placehold.jp/ea580c/ffffff/180x180.png?text=%E2%A6%BF&css=%7B%22font-size%22%3A%22140px%22%7D";
  
  try {
    const img = new Image();
    img.src = logoUrl;
    img.crossOrigin = "Anonymous";
    await new Promise((resolve) => {
      img.onload = resolve;
      img.onerror = resolve;
    });
    if (img.complete && img.naturalWidth > 0) {
        doc.addImage(img, 'PNG', 15, 8, 24, 24);
    }
  } catch (e) {
    console.error("Could not load logo for PDF", e);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont("helvetica", "bold");
  doc.text("CLAY PERFORMANCE", 45, 25);

  if (isPro) {
    doc.setFillColor(245, 158, 11);
    doc.roundedRect(148, 14, 47, 11, 3, 3, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "bold");
    doc.text(texts.proTag, 171.5, 21, { align: 'center' });
  }
  
  // Content Section
  doc.setTextColor(15, 23, 42); // slate-950
  doc.setFontSize(28);
  doc.text(societyName.toUpperCase(), 105, 68, { align: 'center' });

  if (isPro) {
    doc.setFontSize(10);
    doc.setTextColor(180, 83, 9); // amber-700
    doc.setFont("helvetica", "bold");
    doc.text(`★ ${texts.proTag} ★`, 105, 76, { align: 'center' });
  }

  doc.setFontSize(16);
  doc.setTextColor(234, 88, 12); // orange-600
  doc.text(texts.portal, 105, isPro ? 87 : 85, { align: 'center' });

  doc.setTextColor(71, 85, 105); // slate-600
  doc.setFontSize(13);
  doc.setFont("helvetica", "normal");
  doc.text(texts.scan, 105, isPro ? 105 : 108, { align: 'center' });
  doc.text(texts.realtime, 105, isPro ? 112 : 116, { align: 'center' });

  // QR Code box
  const qrTop = sponsorName ? 122 : 130;
  const qrSize = sponsorName ? 112 : 120;
  const qrLeft = (210 - qrSize) / 2;

  doc.setDrawColor(isPro ? 245 : 226, isPro ? 158 : 232, isPro ? 11 : 240);
  doc.setLineWidth(isPro ? 1 : 0.5);
  doc.roundedRect(qrLeft, qrTop, qrSize, qrSize, 5, 5, 'D');

  // QR Code
  try {
    const qrDataUrl = await QRCode.toDataURL(portalUrl, {
      margin: 1,
      width: 400,
      color: {
        dark: '#0f172a', // slate-950
        light: '#ffffff'
      }
    });
    doc.addImage(qrDataUrl, 'PNG', qrLeft + 5, qrTop + 5, qrSize - 10, qrSize - 10);
  } catch (err) {
    console.error(err);
  }

  let cursorY = qrTop + qrSize + 13;

  if (sponsorName) {
    doc.setFillColor(254, 243, 199); // amber-100
    doc.setDrawColor(245, 158, 11); // amber-500
    doc.setLineWidth(0.4);
    doc.roundedRect(45, cursorY - 7, 120, 16, 3, 3, 'FD');
    doc.setTextColor(146, 64, 14); // amber-800
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text(texts.sponsorLabel, 105, cursorY - 1.5, { align: 'center' });
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11.5);
    doc.text(sponsorName.slice(0, 60), 105, cursorY + 5, { align: 'center' });
    cursorY += 20;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text(texts.direct, 105, cursorY, { align: 'center' });
  doc.setTextColor(234, 88, 12);
  doc.setFontSize(14);
  doc.text(portalUrl.replace('https://', '').replace('http://', ''), 105, cursorY + 9, { align: 'center' });

  doc.setTextColor(148, 163, 184); // slate-400
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text(texts.footer, 105, 290, { align: 'center' });

  return doc;
};
