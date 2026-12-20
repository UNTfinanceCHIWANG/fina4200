/* Site settings for the FINA4200 Trading Lab.
   finnhubKey: free API key from https://finnhub.io (Dashboard). It is visible to anyone who views the
   page source, which is normal for a free browser key. Leave it empty to trade at daily closes only.
   firebase: the web app config from the Firebase console. These values are public by design;
   the Firestore security rules (firestore.rules) are what protect student data. */
window.FINA_CONFIG = {
  finnhubKey: '',
  firebase: {
    apiKey: 'AIzaSyA3HHpvK_hI3kY8ODqMMKxoYr994zxve48',
    authDomain: 'fina4200-sim.firebaseapp.com',
    projectId: 'fina4200-sim',
    storageBucket: 'fina4200-sim.firebasestorage.app',
    messagingSenderId: '268519905170',
    appId: '1:268519905170:web:7932d2826e418a61e3934b',
  },
};
