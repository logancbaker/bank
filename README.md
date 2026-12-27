# Bank

A live scoreboard for the dice game Bank. One person keeps score; everyone else joins by QR code or 4-digit code and banks from their own phone.

Free to run: GitHub Pages hosts the site, and Firebase's free Spark plan syncs the phones (up to 100 connected at once, no credit card).

## 1. Set up Firebase

1. Go to https://console.firebase.google.com and sign in with a Google account.
2. Create a project. Any name works; you can turn Google Analytics off. Stay on the free **Spark** plan.
3. Open **Authentication**, get started, and enable **Anonymous** under sign-in methods. Players won't see a login.
4. Open **Realtime Database** (not Firestore) and create a database in **locked mode**.
5. In the database's **Rules** tab, replace everything with the contents of `database.rules.json`, then publish.
6. In **Project settings**, under **Your apps**, add a **Web** app (the `</>` icon). Skip Firebase Hosting.
7. Copy the `firebaseConfig` values it shows into `js/firebase-config.js`. Make sure `databaseURL` is filled in; it's also shown at the top of the Realtime Database page.

These values are meant to be public. The rules from step 5 are what protect the data.

## 2. Put it on GitHub Pages

1. Put these files in a **public** GitHub repository, for example `bank`.
2. In the repository, open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.
3. After a minute or two it's live at `https://YOUR-USERNAME.github.io/bank/`.

## Put it on a phone

It installs from the website, with no app store. On iPhone, open the site in Safari, tap **Share**, then **Add to Home Screen**. On Android, open it in Chrome and tap **Install Bank** on the home page.

## Physical or digital dice

Whoever starts the game chooses. With physical dice, the score keeper enters each roll. With digital dice, players take turns rolling on their own phones and the score fills itself in. Turns go in the order people joined, skipping anyone who has banked, and the next round picks up where the last one left off. The host can roll for someone who has stepped away.

## Rules used

- Rolls 1-3: a 7 adds 70, and doubles count at face value.
- Roll 4 onward: a 7 ends the round, and doubles double the pot. 2 and 12 are always doubles, so use the Double button.
- Banking locks in the current pot. The round ends on a 7 or when everyone has banked.
- Each person can add up to 4 players without a phone and bank for them.
- Someone who joins mid-round starts playing in the next round.

## Try it without Firebase

Needs Node.js 22 or later.

    npm install
    npm run dev         # this computer only; each browser tab is a separate player
    npm run dev:wifi    # phones on your Wi-Fi too: open the Wi-Fi address it prints
    npm test

These local games never touch your Firebase project. If you change `database.rules.json`, publish it again in the Firebase console (step 5 above).
