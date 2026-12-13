import { useEffect } from "react";
import { Link } from "react-router-dom";
import PublicFooter from "../../components/PublicFooter";
import "./PublicPage.css";

type Page = "support" | "privacy-policy" | "terms-of-service";
const titles: Record<Page, string> = {
  support: "Customer Support",
  "privacy-policy": "Privacy Policy",
  "terms-of-service": "Terms of Service",
};
const contact = <a href="mailto:deltapets.support@gmail.com">deltapets.support@gmail.com</a>;

function Support() {
  return <>
    <p>Need help with DeltaPets? Email {contact} for account assistance, bug reports, Ko-fi membership assistance, or payment, billing, and refund inquiries.</p>
    <h2>Account assistance</h2>
    <p>Tell us your player name and describe the sign-in, email confirmation, or account problem. For privacy or account deletion requests, use the same support address.</p>
    <h2>Reporting bugs and technical issues</h2>
    <ul>
      <li>Include the page or game area, what you were doing, and the steps to reproduce the issue.</li>
      <li>Describe what you expected and what happened, including any visible error message.</li>
      <li>Include the approximate time and time zone, device, operating system, and browser.</li>
      <li>Attach a screenshot if useful, after removing personal information and sensitive details.</li>
    </ul>
    <h2>Memberships, billing, and refunds</h2>
    <p>For Ko-fi help, include your membership tier, payment date, amount, and receipt or transaction reference if available. Explain whether you need help with membership access, cancellation, a charge, or a refund request. Do not include full payment details.</p>
    <p>See the <Link to="/terms-of-service">Terms of Service</Link> for membership and cancellation information. A support request does not itself confirm a refund or cancellation.</p>
    <h2>Keep your information safe</h2>
    <p>Never send passwords, sign-in codes, session tokens, full card numbers, card security codes, or banking credentials. Redact these from screenshots and error reports too.</p>
  </>;
}

function Privacy() {
  return <>
    <p>This notice describes the current Closed Alpha implementation and the external services used to support DeltaPets. Optional in-game purchases are planned; this notice does not announce an in-game checkout.</p>
    <h2>Account and player information</h2>
    <p>Registration collects an email address, password, name, and player nickname. Account metadata includes a username and display name. Supabase handles authentication. DeltaPets stores player profiles and gameplay data such as pets, progress, inventory, virtual currency balances, and game actions to operate and save the game. Player-facing profiles can display player names and gameplay information.</p>
    <p>If you email support, the message, sender address, and details or attachments you choose to provide are used to investigate and respond to your request.</p>
    <h2>Gameplay and technical records</h2>
    <p>Saved game records include Kith species, stats, traits, levels, XP, skills, eggs, inventory, Dots and other currency, teams, and transaction history. The Registry records egg exchanges, adoption listings and ownership transfers. These records support saved progress, correct balances, and prevention of duplicate transactions. Diagnostic logs can include account or Kith identifiers, timestamps, actions, and error details for troubleshooting and abuse investigation.</p>
    <h2>Browser storage and cookies</h2>
    <p>DeltaPets uses browser session storage for authentication sessions and token refresh. Local storage remembers the login identifier and Closed Alpha access status. Gameplay features also use local or session storage for local state. Clearing browser storage can remove remembered settings or sign you out.</p>
    <p>External services may use cookies or similar storage under their own policies. The full cookie and tracking inventory, including hosting and payment services, remains subject to review; this notice does not promise that all services are cookie-free.</p>
    <h2>Services, storage, and disclosure</h2>
    <p>Supabase provides authentication and database services for account and game records. The hosting configuration uses Render to serve the game and API. These services process information needed to provide those functions. Hosting and infrastructure services may process connection information, such as IP addresses and request details; exact logging, storage locations, and retention settings require confirmation.</p>
    <p>Support email is handled through Gmail. When you follow the DeltaPets Ko-fi link, Ko-fi handles the membership experience. Where Stripe is offered at checkout, Stripe processes the payment information you submit. Payment and membership records are handled under those services’ policies. Do not send payment credentials to DeltaPets support.</p>
    <p>See the providers’ privacy notices: <a href="https://supabase.com/privacy">Supabase</a>, <a href="https://render.com/privacy">Render</a>, <a href="https://policies.google.com/privacy">Google</a>, <a href="https://more.ko-fi.com/privacy">Ko-fi</a>, and <a href="https://stripe.com/privacy">Stripe</a>.</p>
    <p>The game loads fonts from Google Fonts, so opening a page can send a font request and connection information to Google. The code also permits a Cloudflare analytics script; whether Cloudflare proxying or analytics is enabled, and its actual data handling, must be confirmed from the deployed configuration before publication. A permitted script is not evidence that analytics is active.</p>
    <h2>Use and protection</h2>
    <p>Account and gameplay information supports sign-in, saved progress, player-facing features, and troubleshooting. Authentication and protected game requests use access checks. No absolute security guarantee is made. Information sent to external services is also subject to their handling practices; do not include sensitive information in player names or bug reports.</p>
    <h2>Retention</h2>
    <p>Account and gameplay records persist so you can return to your game. This draft does not set a retention deadline. Jayden must approve retention and deletion rules for active and inactive accounts, Registry transaction records, diagnostic logs, support correspondence, and backups, including any records that need to remain after account closure. Provider retention settings also require confirmation.</p>
    <h2>Children’s privacy</h2>
    <p>Age eligibility, age checks, and parental consent procedures have not been finalized. This draft does not authorize participation at a particular age or claim that children’s privacy requirements have been satisfied. Parents or guardians with a concern about a child’s account or information can contact {contact}; do not send identity documents or additional information about a child unless an appropriate verification process has been agreed.</p>
    <h2>Deletion and privacy requests</h2>
    <p>Contact {contact} to request account deletion, correction, or information about your data. Include your player name and the request, but never your password. The deletion procedure, identity-verification steps, retention periods, backup handling, and response timing have not yet been finalized. Deleting a game account should not be assumed to cancel a Ko-fi membership or remove records held independently by payment services.</p>
    <h2>Pending Jayden’s review</h2>
    <p>Before publication, confirm the complete data and disclosure inventory, provider settings and regions, logs and backups, retention and deletion procedures, and any additional privacy notices required. Age eligibility, age checks, parental involvement, and handling of children’s information are unresolved. This draft sets no age threshold and makes no legal-compliance claim. Planned purchases require another privacy review before launch.</p>
  </>;
}

function Terms() {
  return <>
    <p>DeltaPets is an independent browser game in Closed Alpha. These draft terms describe player responsibilities and the current service. Policy decisions listed below require Jayden’s approval before publication.</p>
    <h2>Accounts and security</h2>
    <p>Use account information you are entitled to provide, keep your login details private, and take care when using shared devices. Do not use another player’s account or share passwords. Contact {contact} if you suspect unauthorized access or need account assistance.</p>
    <h2>Acceptable player behavior</h2>
    <p>Treat other players respectfully. Do not harass, impersonate, threaten, or disclose another person’s private information. Do not attempt unauthorized access, disrupt the service, cheat, use automation to bypass gameplay limits, duplicate items or currency, manipulate trades, or exploit bugs to affect gameplay or other players’ data. Do not repeatedly use a known exploit; report it without sharing other players’ private information. Report bugs through <Link to="/support">Customer Support</Link>.</p>
    <h2>Intellectual property and original artwork</h2>
    <p>DeltaPets’ original artwork, characters, lore, branding, and code are protected creative materials. Playing the game does not transfer ownership of those materials or grant permission to redistribute or commercially reuse them. Third-party materials remain subject to their respective licenses. Contact support with permission or ownership questions.</p>
    <h2>Virtual items and currencies</h2>
    <p>Kith, eggs, items, Dots, Crystals, and Elemental Deltas are gameplay features. Registry exchange and adoption prices are shown before confirmation; an exchange removes the egg from your storage, and a successful adoption places the Kith in your storage. Their balance, availability, and behavior may change during testing. Optional in-game purchases are planned and are separate from current Ko-fi support. Purchase, transfer, redemption, and refund rules for future paid virtual content require approval before that content launches.</p>
    <h2>Closed Alpha and service availability</h2>
    <p>The Closed Alpha is unfinished. Bugs, interruptions, maintenance, and changes can affect access and saved progress. Features and release plans may change. No uninterrupted service, permanent availability, release date, or preservation of Alpha progress is promised here.</p>
    <h2>Ko-fi memberships and recurring payments</h2>
    <p>Optional support is available through <a href="https://ko-fi.com/deltapets/tiers">DeltaPets on Ko-fi</a>. Review the tier description, price, billing frequency, and checkout terms before paying. Memberships involve recurring payments until cancelled under the checkout terms. A membership does not itself promise future game features or an in-game purchase system.</p>
    <h2>Membership cancellation</h2>
    <p>Manage cancellation through the Ko-fi account used to join. Follow <a href="https://help.ko-fi.com/hc/en-us/articles/360007556993-How-to-help-a-supporter-cancel-their-membership">Ko-fi’s cancellation guidance</a> or contact {contact} if you cannot locate the membership. Do not assume that stopping play or requesting game-account deletion cancels recurring payments.</p>
    <h2>Payment and refund inquiries</h2>
    <p>Contact {contact} about billing errors, payment questions, or refund requests. Include the payment date, amount, and receipt reference, without card or banking credentials. DeltaPets-specific refund eligibility, deadlines, and cancellation effects are pending approval; this draft does not promise or rule out a refund.</p>
    <h2>Account termination</h2>
    <p>Contact support if you want to close your account or question an access restriction. Grounds and procedures for suspension or termination, notices, appeals, and effects on player data or paid memberships require Jayden’s approval. This draft does not create an automatic termination or refund policy.</p>
    <h2>Changes and questions</h2>
    <p>Use <Link to="/support">Customer Support</Link> for questions about these terms or a transaction. The final terms need an effective date and an approved process for notifying players of material changes. These review drafts are not a notice that new terms have taken effect.</p>
    <h2>Pending Jayden’s approval</h2>
    <p>Age and regional eligibility, refund terms, membership benefits and cancellation effects, virtual-content rules, account enforcement and appeals, and the effective date remain undecided. Ownership and third-party permissions also need confirmation. These pages do not assert a registered business entity or a governing jurisdiction.</p>
  </>;
}

export default function PublicPage({ page }: { page: Page }) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${titles[page]} | DeltaPets`;
    window.scrollTo(0, 0);
    return () => { document.title = previousTitle; };
  }, [page]);

  return <div className="appRoot publicPageRoot">
    <header className="appHeader publicPageHeader">
      <Link className="logoBlock" to="/" aria-label="Go to DeltaPets home">
        <span className="logoTriangle">△</span><span className="logoText">DeltaPets</span>
      </Link>
    </header>
    <main className="appContent">
      <article className="dp-standard-panel-purple publicPage" aria-labelledby="public-page-title">
        <div className="publicPageCopy">
          <h1 id="public-page-title">{titles[page]}</h1>
          {page !== "support" && <p className="publicPageReview"><strong>Local review draft — pending Jayden’s approval.</strong> Updated December 12, 2026; not an effective-date announcement.</p>}
          {page === "support" ? <Support /> : page === "privacy-policy" ? <Privacy /> : <Terms />}
        </div>
      </article>
    </main>
    <PublicFooter />
  </div>;
}
