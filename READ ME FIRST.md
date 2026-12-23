# Bamdoku for iPhone

These files are the whole app. A Mac in the cloud (Codemagic) turns them into something you can put on your iPhone.
Do the steps on your Windows PC. You do not need to change any code.

## Part 1: a free test, without an Apple account

1. Make a free account on github.com. Make a new repository, call it `bamdoku` and choose **Private**.
2. Unzip these files on your PC. On the page of the repository choose **uploading an existing file**. Open the unzipped folder, select everything inside it and drag it into the page. Press **Commit changes**.
3. Make a free account on codemagic.io and sign in with GitHub. Press **Add application** and choose `bamdoku`. It finds the file `codemagic.yaml` by itself.
4. Press **Start new build** and choose **1 - Test build with pictures**.
5. Wait until it is done. Under **Artifacts** you find two pictures of the app on a pretend iPhone. The first one shows the tutorial, the second one shows the start screen.

If a step turns red, copy the red text and send it to Claude.

## Part 2: on your own iPhone (needs the Apple Developer Program, 99 US dollars a year)

1. Join on developer.apple.com/programs.
2. On developer.apple.com go to **Certificates, Identifiers & Profiles**, then **Identifiers**, then **+**, then **App IDs**, then **App**. Bundle ID: `com.bamdoku.game`. If that name is taken, choose another one and write the same one behind `BUNDLE_ID` in `codemagic.yaml`.
3. On appstoreconnect.apple.com go to **Apps**, then **+**, then **New App**. Choose iOS, the name Bamdoku and the same Bundle ID.
4. In App Store Connect go to **Users and Access**, then **Integrations**, then **App Store Connect API**. Make a key with the role **App Manager** and download it. You can download it only once.
5. In Codemagic go to **Team settings**, then **Team integrations**, then **Developer Portal**. Add the key and call it `Bamdoku`.
6. On your PC open PowerShell and run this line. Press Enter twice when it asks for a passphrase:
   `ssh-keygen -t rsa -b 2048 -m PEM -f bamdoku_key`
   Open the new file `bamdoku_key` (the one without .pub) in Notepad and copy everything.
7. In Codemagic open the app, then **Environment variables**. Name: `CERTIFICATE_PRIVATE_KEY`. Value: paste the text. Group: `signing`. Turn **Secret** on. Never send this text to anyone, and do not upload the file to GitHub.
8. Start the build **2 - Real app to TestFlight**. After it is done, Apple needs a little time. Then get the app **TestFlight** on your iPhone, add yourself as a tester in App Store Connect, and install Bamdoku.

## Part 3: your own ads

The app now shows Google's test ads. They earn no money.
Make an account on admob.google.com, add an iOS app, and make three ad units: **Banner**, **Interstitial** and **Rewarded**. Put the four numbers in `settings.json`. Also make the European consent message in AdMob under **Privacy & messaging**.
Never tap your own real ads. Google can close your account for that.

How often ads come is in `game/index.html`, in the line that starts with `var ADRULE`: `free:20` (no ads in the first 20 levels), `min:7`, `max:12`.

## What is not finished

- The other players in Competitive and Today's Ranking are practice pandas. Real players against each other need an online service, which comes later.
- Before the App Store you also need a privacy policy, store pictures and the answers about privacy and age in App Store Connect.
- The app has been tested on a computer only, not yet on an iPhone.

## When the game changes

Replace `game/index.html` (and the pictures in `game/p`) and start a new build.
