/**
 * The fictional platform: "Andorinha", a payments and shopping app.
 *  tier   1 = customers stop, 2 = customers notice, 3 = internal
 *  rps    typical requests (or messages) per second: block height in the city
 *  reach  share of active customers (%) that touch the service in a normal hour
 *  slo    monthly availability objective, %
 *  deps   services it calls. A failure travels from a dependency to its callers.
 *  cell   [x, z] in the 5 × 5 isometric city; tall blocks sit at the back, payments near the front
 */
export const SERVICES = [
  { id: 'edge-cdn', tier: 1, rps: 9200, reach: 100, slo: 99.95, team: 'edge', component: 'app', metric: 'availability', deps: [], cell: [0, 0] },
  { id: 'checkout-web', tier: 1, rps: 3100, reach: 48, slo: 99.9, team: 'edge', component: 'app', metric: 'availability', deps: ['api-gateway', 'payments-api', 'cart-service'], cell: [3, 0] },
  { id: 'mobile-bff', tier: 1, rps: 5400, reach: 82, slo: 99.9, team: 'edge', component: 'app', metric: 'availability', deps: ['api-gateway', 'accounts-api', 'payments-api'], cell: [2, 0] },
  { id: 'partner-portal', tier: 3, rps: 240, reach: 3, slo: 99.5, team: 'edge', component: 'app', metric: 'availability', deps: ['api-gateway', 'webhooks'], cell: [3, 4] },
  { id: 'api-gateway', tier: 1, rps: 8600, reach: 96, slo: 99.95, team: 'platform', component: 'api', metric: 'availability', deps: ['auth-service'], cell: [1, 0] },
  { id: 'auth-service', tier: 1, rps: 4100, reach: 71, slo: 99.95, team: 'identity', component: 'login', metric: 'errors', deps: ['accounts-db', 'redis-cache'], cell: [1, 1] },
  { id: 'accounts-api', tier: 1, rps: 2900, reach: 64, slo: 99.9, team: 'identity', component: 'login', metric: 'latency', deps: ['accounts-db'], cell: [2, 1] },
  { id: 'cart-service', tier: 2, rps: 1700, reach: 37, slo: 99.9, team: 'commerce', component: 'shop', metric: 'latency', deps: ['redis-cache', 'pricing-engine'], cell: [4, 1] },
  { id: 'payments-api', tier: 1, rps: 2600, reach: 62, slo: 99.95, team: 'payments', component: 'payments', metric: 'latency', money: true, deps: ['payments-db', 'fraud-score'], cell: [3, 3] },
  { id: 'pix-gateway', tier: 1, rps: 1900, reach: 44, slo: 99.95, team: 'payments', component: 'payments', metric: 'errors', money: true, deps: ['payments-api', 'ledger'], cell: [2, 3] },
  { id: 'card-processor', tier: 1, rps: 1300, reach: 31, slo: 99.9, team: 'payments', component: 'payments', metric: 'errors', money: true, deps: ['payments-api', 'ledger'], cell: [3, 2] },
  { id: 'catalog-api', tier: 2, rps: 3300, reach: 55, slo: 99.9, team: 'commerce', component: 'shop', metric: 'latency', deps: ['redis-cache', 'search-index'], cell: [0, 3] },
  { id: 'ledger', tier: 1, rps: 1500, reach: 40, slo: 99.99, team: 'payments', component: 'payments', metric: 'availability', money: true, deps: ['ledger-db'], cell: [2, 2] },
  { id: 'fraud-score', tier: 2, rps: 1250, reach: 33, slo: 99.9, team: 'risk', component: 'payments', metric: 'latency', deps: ['feature-flags'], cell: [2, 4] },
  { id: 'pricing-engine', tier: 2, rps: 900, reach: 35, slo: 99.9, team: 'commerce', component: 'shop', metric: 'latency', deps: [], cell: [0, 4] },
  { id: 'search-index', tier: 2, rps: 1100, reach: 29, slo: 99.5, team: 'data-platform', component: 'shop', metric: 'lag', deps: ['event-bus'], cell: [1, 3] },
  { id: 'event-bus', tier: 1, rps: 7200, reach: 40, slo: 99.95, team: 'platform', component: 'api', metric: 'lag', deps: [], cell: [0, 1] },
  { id: 'notifications', tier: 2, rps: 1400, reach: 38, slo: 99.9, team: 'messaging', component: 'messages', metric: 'availability', deps: ['event-bus'], cell: [1, 4] },
  { id: 'webhooks', tier: 2, rps: 800, reach: 9, slo: 99.5, team: 'messaging', component: 'api', metric: 'lag', deps: ['event-bus'], cell: [4, 3] },
  { id: 'reporting-etl', tier: 3, rps: 180, reach: 1, slo: 99, team: 'data-platform', component: null, metric: 'lag', deps: ['ledger-db', 'event-bus'], cell: [4, 4] },
  { id: 'payments-db', tier: 1, rps: 3600, reach: 62, slo: 99.99, team: 'payments', component: null, metric: 'saturation', money: true, deps: [], cell: [1, 2] },
  { id: 'ledger-db', tier: 1, rps: 1650, reach: 40, slo: 99.99, team: 'payments', component: null, metric: 'saturation', money: true, deps: [], cell: [4, 2] },
  { id: 'accounts-db', tier: 1, rps: 3000, reach: 71, slo: 99.99, team: 'identity', component: null, metric: 'saturation', deps: [], cell: [4, 0] },
  { id: 'redis-cache', tier: 2, rps: 6400, reach: 58, slo: 99.9, team: 'platform', component: null, metric: 'saturation', deps: [], cell: [0, 2] },
  { id: 'feature-flags', tier: 2, rps: 2100, reach: 50, slo: 99.95, team: 'platform', component: null, metric: 'errors', deps: [], cell: [3, 1] },
];

/** What customers see on the public status page. Internal names never appear there. */
export const COMPONENTS = ['app', 'login', 'payments', 'shop', 'messages', 'api'];

export const serviceById = (id) => SERVICES.find((x) => x.id === id);

/** People are fictional. "me" is the visitor. */
export const PEOPLE = [
  { id: 'me', name: 'You', role: 'responder' },
  { id: 'bea', name: 'Bea Moraes', role: 'commander' },
  { id: 'davi', name: 'Davi Prado', role: 'commander' },
  { id: 'iris', name: 'Iris Tanaka', role: 'engineer' },
  { id: 'noel', name: 'Noel Farias', role: 'engineer' },
  { id: 'rute', name: 'Rute Bastos', role: 'support' },
];
export const personById = (id) => PEOPLE.find((p) => p.id === id);
export const ME = 'me';
export const ENVIRONMENT = 'prod-sa-east';
/** Customers active in a normal hour; turns an impact percentage into people. */
export const ACTIVE_CUSTOMERS = 5400;
