import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createTransport, type Transporter } from 'nodemailer';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Odesílání přes SMTP z prostředí (docs/deployment.md – E-maily); bez `SMTP_URL` null. */
export interface SmtpConfig {
  /** `smtp://uživatel:heslo@server:587` nebo `smtps://…:465`. */
  url: string;
  /** Odesílatel, např. `Bohemia <bohemia@example.com>`. */
  from: string;
}

/** Nastavení SMTP z prostředí; `SMTP_URL` bez `MAIL_FROM` (a naopak) je chyba nastavení. */
export function smtpConfig(env: Readonly<Record<string, string | undefined>>): SmtpConfig | null {
  const url = env.SMTP_URL?.trim() ?? '';
  const from = env.MAIL_FROM?.trim() ?? '';
  if (url === '' && from === '') return null;
  if (url === '' || from === '') {
    throw new Error('Odesílání e-mailů potřebuje SMTP_URL i MAIL_FROM.');
  }
  if (!/^smtps?:\/\//.test(url)) {
    throw new Error('SMTP_URL musí začínat smtp:// nebo smtps://.');
  }
  return { url, from };
}

let transport: { url: string; transporter: Transporter } | undefined;

function transporterFor(url: string): Transporter {
  if (transport?.url !== url) transport = { url, transporter: createTransport(url) };
  return transport.transporter;
}

/**
 * Pošle e-mail přes SMTP (`SMTP_URL`, `MAIL_FROM`). Bez nich se ve vývoji jen vypíše do terminálu
 * a v produkci je to chyba. S MAIL_OUTBOX_DIR se navíc ukládá do outbox.jsonl, odkud ho čtou e2e
 * testy. Text e-mailu (odkaz s tokenem) se s nastaveným SMTP nevypisuje.
 */
export async function sendMail(mail: Mail): Promise<void> {
  const smtp = smtpConfig(process.env);
  const outboxDir = process.env.MAIL_OUTBOX_DIR;
  if (!smtp && process.env.NODE_ENV === 'production' && !outboxDir) {
    throw new Error('Odesílání e-mailů není nastavené (SMTP_URL a MAIL_FROM).');
  }
  if (smtp) {
    await transporterFor(smtp.url).sendMail({
      from: smtp.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
    });
  } else {
    console.log(`\n✉️  E-mail pro ${mail.to}: ${mail.subject}\n${mail.text}\n`);
  }

  if (outboxDir) {
    await mkdir(outboxDir, { recursive: true });
    await appendFile(path.join(outboxDir, 'outbox.jsonl'), JSON.stringify(mail) + '\n');
  }
}

export function verificationMail(to: string, url: string): Mail {
  return {
    to,
    subject: 'Bohemia – potvrď svůj e-mail',
    text: `Pro dokončení registrace do hry Bohemia otevři tento odkaz:\n${url}\n\nPokud registrace nebyla od tebe, e-mail ignoruj.`,
  };
}

export function resetPasswordMail(to: string, url: string): Mail {
  return {
    to,
    subject: 'Bohemia – nastavení nového hesla',
    text: `Nové heslo si nastavíš na tomto odkazu (platí hodinu):\n${url}\n\nPokud žádost nebyla od tebe, e-mail ignoruj – heslo zůstane beze změny.`,
  };
}
