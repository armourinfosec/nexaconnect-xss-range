// Hydrates the server-rendered integration page.
import { hydrateRoot } from 'react-dom/client';
import { IntegrationPage } from '../shared/IntegrationPage.jsx';

const root = document.getElementById('integration-root');
if (root && window.__NEXA_STATE__) {
  hydrateRoot(root, <IntegrationPage data={window.__NEXA_STATE__} />);
}
