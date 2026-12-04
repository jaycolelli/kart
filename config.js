/* Deployment settings. Leave server empty when this page is served by the kart server itself (same origin, path /ws).
   When the client is hosted elsewhere (for example GitHub Pages), set server to the hosted endpoint, e.g. "wss://kart.example.com/ws".
   joinUrl is what the admin QR code and the deck slide point people to; empty means "this folder on this site". */
window.KART_CONFIG = {
  server: 'wss://172-235-32-25.ip.linodeusercontent.com/ws',
  joinUrl: 'https://jaycolelli.github.io/kart/'
};
