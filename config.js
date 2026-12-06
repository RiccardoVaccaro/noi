// Impostazioni dell'app 🩷 (usate sia dalla pagina sia dal service worker).
self.NOI = {
  // Indirizzo della web app Apps Script (Pubblica → Nuovo deployment → App web).
  API: 'https://script.google.com/macros/s/AKfycbwES3pvtVgPU1f6TJIA9cINXJWvs7gFCTj1HzlZnjhhn-Jocj7zR0koqIUTM43Y9RalIA/exec',
  // Firebase Cloud Messaging per le notifiche: null finché non è configurato.
  FIREBASE: {
    apiKey: 'AIzaSyD1dj_0myugLL1_1OZ0sR00kQS_RclAXsw',
    authDomain: 'falco-vi.firebaseapp.com',
    projectId: 'falco-vi',
    storageBucket: 'falco-vi.firebasestorage.app',
    messagingSenderId: '374942422043',
    appId: '1:374942422043:web:f1302756ee4068e692d4be'   // app web "noi", separata da FVI
  },
  VAPID: 'BIdBMPzDWZc8ItIDyU_FMREjGnQ2ZVPpj6vpbFB3nCcTy-NHeOxORynPETN0b52o-YRKKDTZRyI0YtidfktJ2yg'
};
