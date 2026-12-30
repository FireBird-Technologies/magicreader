import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";

/** Privacy policy and terms of service. Same operator and contact as the other Firebird sites. */
export const LEGAL = {
  operator: "Firebird Technologies",
  site: "Magicreader",
  url: "https://magicreader.io",
  contact: "arslan@firebird-technologies.com",
  updated: "December 29, 2026",
} as const;

function LegalPage({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  useEffect(() => {
    const prev = document.title;
    document.title = `${title} · Magicreader`;
    const meta = document.head.querySelector('meta[name="description"]');
    const prevDesc = meta?.getAttribute("content") ?? null;
    meta?.setAttribute("content", description);
    window.scrollTo(0, 0);
    return () => {
      document.title = prev;
      if (meta && prevDesc !== null) meta.setAttribute("content", prevDesc);
    };
  }, [title, description]);

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-12">
      <header className="rise">
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em]">{title}</h1>
        <p className="mt-3 text-sm text-muted">Last updated: {LEGAL.updated}</p>
      </header>
      <div className="legal mt-10 space-y-10 text-[15px] leading-relaxed text-ink/85 [&_a]:text-sun [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_h3]:mb-1 [&_h3]:mt-4 [&_h3]:font-semibold [&_h3]:text-ink [&_li]:mt-1.5 [&_p+p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-6">
        {children}
      </div>
    </div>
  );
}

const Mail = () => <a href={`mailto:${LEGAL.contact}`}>{LEGAL.contact}</a>;

export function PrivacyPolicy() {
  return (
    <LegalPage eyebrow="Your data" title="Privacy policy" description="How Magicreader collects, uses and protects your information.">
      <section>
        <h2>1. Who we are</h2>
        <p>
          {LEGAL.operator} ("we", "us") operates {LEGAL.site} at <a href={LEGAL.url}>magicreader.io</a> (the "Service"). This policy
          explains what we collect when you use the Service, why, who we share it with and the choices you have.
        </p>
      </section>

      <section>
        <h2>2. What we collect</h2>
        <h3>Account information</h3>
        <p>
          Your email address and name. If you sign in with Google we receive your Google account ID, name, email and profile picture.
          If you sign up with email we store a salted hash of your password (never the password itself) and send you one time
          verification codes.
        </p>
        <h3>Your books</h3>
        <p>
          When you upload a PDF, DOCX, TXT or Markdown file, or a call transcript (VTT or SRT), we extract its text and store it as the pages and chapters of your book.
          We do not keep the original file. We also store what we make for you: the book's style and characters, illustrations,
          animated pages, narration audio, music and exports.
        </p>
        <h3>Voices</h3>
        <p>
          If you clone a voice, the recording you upload is sent to our voice provider to create the voice. If you design a voice,
          we send your description. We store the resulting voice's ID and name so you can use it in your books. Only clone a voice
          that is yours or that you have permission to use.
        </p>
        <h3>Payments</h3>
        <p>
          Payments are handled by Stripe. We never see or store your card details. We keep your Stripe customer ID and whether your
          plan is active.
        </p>
        <h3>Things you tell us</h3>
        <p>Answers to the short survey on your first book, feedback messages and ratings, and anything you send us by email.</p>
        <h3>Usage and device information</h3>
        <p>
          Our servers log technical information such as your IP address, browser and the requests made, to run and secure the Service.
          We use Google Tag Manager and Google Analytics to understand how the site is used, which set cookies and collect
          information such as pages viewed, device type and approximate location.
        </p>
      </section>

      <section>
        <h2>3. How we use it</h2>
        <ul>
          <li>To create and run your account and sign you in</li>
          <li>To turn your documents into illustrated, narrated books and keep them in your library</li>
          <li>To take payments and manage your plan</li>
          <li>To send sign in codes, password resets and, unless you unsubscribe, occasional product update emails</li>
          <li>To answer feedback and support requests</li>
          <li>To understand usage, fix problems, prevent abuse and improve the Service</li>
        </ul>
        <p>We do not sell your personal information, and we do not use your books to train AI models.</p>
      </section>

      <section>
        <h2>4. Who we share it with</h2>
        <p>We share information only with service providers that help us run the Service, and only what they need:</p>
        <ul>
          <li>AI providers that write scene prompts and summaries and generate illustrations, video, narration, voices and music (including ElevenLabs and our language model provider). They receive the text and prompts needed for your book.</li>
          <li>Stripe, for payments</li>
          <li>Resend, for email</li>
          <li>Google, for sign in and analytics</li>
          <li>Hosting and storage providers, including DigitalOcean, Cloudflare and our database provider</li>
        </ul>
        <p>
          We may also disclose information if the law requires it, to protect our rights or users, or as part of a merger or sale of
          the business.
        </p>
      </section>

      <section>
        <h2>5. Shared books</h2>
        <p>
          If you create a share link for a book, anyone with the link can read and listen to it without signing in. You can turn a
          share link off at any time.
        </p>
      </section>

      <section>
        <h2>6. Storage in your browser</h2>
        <p>
          We store your sign in token, your light or dark theme and your reader settings in your browser's local storage. Analytics
          cookies are described above. You can clear these in your browser settings at any time.
        </p>
      </section>

      <section>
        <h2>7. How long we keep it</h2>
        <p>
          We keep your account and books until you delete them or ask us to delete your account. You can delete books, pages, share
          links and voices yourself in the app. To delete your account and everything in it, email <Mail />. Some records, such as
          payment records, may be kept longer where the law requires.
        </p>
      </section>

      <section>
        <h2>8. Your choices and rights</h2>
        <p>
          You can unsubscribe from update emails with the link in any email. Depending on where you live, you may have the right to
          access, correct, export or delete your personal information, or to object to how we use it. To make a request, email{" "}
          <Mail />.
        </p>
      </section>

      <section>
        <h2>9. Security</h2>
        <p>
          We use encrypted connections, hashed passwords and access controls to protect your information. No system is perfectly
          secure, so we cannot guarantee absolute security.
        </p>
      </section>

      <section>
        <h2>10. Children</h2>
        <p>
          The Service is not directed to children under 13, and accounts are for adults. Parents can use it to make books for their
          children. If you believe a child has given us personal information, contact us and we will delete it.
        </p>
      </section>

      <section>
        <h2>11. Changes</h2>
        <p>
          We may update this policy. We will change the date at the top, and for significant changes we will tell you by email or in
          the app.
        </p>
      </section>

      <section>
        <h2>12. Contact</h2>
        <p>
          Questions about privacy: <Mail />. See also our <Link to="/terms">terms of service</Link>.
        </p>
      </section>
    </LegalPage>
  );
}

export function TermsOfService() {
  return (
    <LegalPage eyebrow="The rules" title="Terms of service" description="The terms that apply when you use Magicreader.">
      <section>
        <h2>1. Agreement</h2>
        <p>
          These terms are an agreement between you and {LEGAL.operator}, which operates {LEGAL.site} at{" "}
          <a href={LEGAL.url}>magicreader.io</a>. By using the Service you agree to them. If you do not agree, do not use the Service.
        </p>
      </section>

      <section>
        <h2>2. Your account</h2>
        <p>
          You must be at least 18, or the age of majority where you live, to create an account. Keep your sign in details secure; you
          are responsible for activity on your account. Give us accurate information.
        </p>
      </section>

      <section>
        <h2>3. What the Service does</h2>
        <p>
          {LEGAL.site} turns documents you upload into illustrated, narrated books using AI. AI output can be inaccurate, inconsistent
          or unexpected. Summaries may leave things out, and illustrations and narration may not match what you imagined. Review what
          you make before you share or rely on it.
        </p>
      </section>

      <section>
        <h2>4. Your content</h2>
        <p>
          You keep ownership of the documents you upload. You give us a limited licence to store, process and transform them, and to
          send them to our service providers, only to provide the Service to you and to anyone you share a book with.
        </p>
        <p>You promise that you have the rights to everything you upload, and that it does not break the law or anyone's rights.</p>
        <p>
          Subject to these terms and our providers' terms, you may use the books, images, audio and videos the Service makes for you,
          including outside the Service. AI generated material may not be protected by copyright in every country, and similar output
          may be produced for others.
        </p>
      </section>

      <section>
        <h2>5. Voices</h2>
        <p>
          Only clone a voice that is your own, or that you have clear permission from its owner to clone. Do not use any voice to
          impersonate a real person, mislead people or harm anyone.
        </p>
      </section>

      <section>
        <h2>6. Acceptable use</h2>
        <p>Do not use the Service to:</p>
        <ul>
          <li>Upload material you do not have the right to use, including copyrighted books you do not own the rights to share</li>
          <li>Make sexual content involving minors, or content that is illegal, hateful, harassing or that promotes violence</li>
          <li>Infringe anyone's intellectual property, privacy or publicity rights</li>
          <li>Break, overload, scrape or reverse engineer the Service, or get around its limits</li>
          <li>Resell access to the Service without our written permission</li>
        </ul>
        <p>We may remove content or suspend accounts that break these rules.</p>
      </section>

      <section>
        <h2>7. Plans and payments</h2>
        <p>
          The free plan has limits shown in the app. Paid plans are billed through Stripe at the price shown at checkout, and taxes may
          apply. Unless the law requires otherwise or we say so at checkout, payments are non-refundable. If you think you were charged
          by mistake, email <Mail /> and we will look into it. We may change prices for future purchases with notice.
        </p>
      </section>

      <section>
        <h2>8. Sharing</h2>
        <p>
          When you create a share link, anyone with it can open the book. You are responsible for what you share and who you share it
          with.
        </p>
      </section>

      <section>
        <h2>9. Our Service</h2>
        <p>
          The Service, its design, house narrators, art styles and software belong to us or our licensors. We may change, add or remove
          features, and we may suspend or end the Service with reasonable notice where we can.
        </p>
      </section>

      <section>
        <h2>10. Ending</h2>
        <p>
          You can stop using the Service at any time and ask us to delete your account. We may suspend or end your access if you break
          these terms or if we must for legal reasons.
        </p>
      </section>

      <section>
        <h2>11. Disclaimers</h2>
        <p>
          The Service is provided "as is" and "as available", without warranties of any kind, express or implied, including fitness for
          a particular purpose and non-infringement. We do not promise the Service will be uninterrupted, error free or that your
          content will never be lost, so keep your own copies of anything important.
        </p>
      </section>

      <section>
        <h2>12. Limitation of liability</h2>
        <p>
          To the fullest extent the law allows, {LEGAL.operator} is not liable for any indirect, incidental, special, consequential or
          punitive damages, or for lost profits, data or goodwill. Our total liability for any claim relating to the Service is limited
          to the amount you paid us in the 12 months before the claim, or 50 US dollars if that is more.
        </p>
      </section>

      <section>
        <h2>13. Indemnity</h2>
        <p>
          You agree to cover our reasonable costs from claims by others that arise from your content or your breach of these terms.
        </p>
      </section>

      <section>
        <h2>14. Changes and law</h2>
        <p>
          We may update these terms. We will change the date at the top, and for significant changes we will tell you by email or in
          the app. Continuing to use the Service means you accept the new terms. These terms are governed by the laws applicable in the
          operator's jurisdiction, and nothing in them limits rights you have under the consumer laws where you live.
        </p>
      </section>

      <section>
        <h2>15. Contact</h2>
        <p>
          Questions about these terms: <Mail />. See also our <Link to="/privacy">privacy policy</Link>.
        </p>
      </section>
    </LegalPage>
  );
}
