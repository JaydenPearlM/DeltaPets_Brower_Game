import { Link } from "react-router-dom";

export default function PublicFooter() {
  return (
    <footer className="appCopyright">
      <div className="appCopyrightInner">
        <div className="appCopyrightTitle">△ DELTAPETS</div>
        <div className="appCopyrightLegal">
          <span>© 2026 DeltaPets. All rights reserved.</span>
          <span>Independent game project.</span>
        </div>
        <nav className="appCopyrightLinks" aria-label="Support and policies">
          <Link to="/support">Customer Support</Link>
          <Link to="/privacy-policy">Privacy Policy</Link>
          <Link to="/terms-of-service">Terms of Service</Link>
          <a href="mailto:deltapets.support@gmail.com">deltapets.support@gmail.com</a>
        </nav>
      </div>
    </footer>
  );
}
