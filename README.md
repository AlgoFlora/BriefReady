# BriefReady

BriefReady turns a client’s message into a short quiz and a project brief. It helps freelancers and clients agree on what to build before work starts.

For example, a bakery asks for a website with delivery. BriefReady asks about delivery areas, payment and design. As the client answers, the plan and its clarity score update together.

## Run it locally

Install [Node.js 24](https://nodejs.org/) and Git. Open a terminal and run these commands.

```sh
git clone https://github.com/AlgoFlora/BriefReady.git
cd BriefReady
npm ci
npm run models
npm run build
npm run demo
```

Open [BriefReady](http://127.0.0.1:3217/) and create a workspace. The first setup downloads two AI models. No paid API key is required.

## Try it in five steps

1. Choose **New project**. Pick the bakery or clinic sample, type a request or upload a text file.
2. Select **Check privacy**, review the message and choose **Create project**.
3. Open the quiz. Answer a few questions and use **Preview** to see the updated plan. Practice answers are saved, so use a sample project for a demo.
4. Submit the answers and select **Back to dashboard**. Find the project in **Recent activity**.
5. Open **Projects → Open workspace**. Explore the **Project map**, then open **Project brief** to check off tasks or download the plan.

Choose **Tour** to replay the guide at any time.

## Share a quiz by phone

Leave the app running. Open a second terminal in the project folder. Install the Cloudflare tool once, then start sharing.

```sh
npm exec -- cloudflared bin install
npm run share
```

Open **Quiz & Client Link** and copy the full HTTPS link or show the QR code. Only the quiz is shared. Anyone with the link can answer, so send it privately.

Keep the computer online. Restarting the tunnel can change the address. Use **Revoke** to disable a link or run `npm run stop:share` to stop sharing.

## What runs on your computer

- **Next.js and SQLite** run the app and store projects locally.
- **MiniLM** helps rank questions. Rules connect the answers to the original request.
- **Tesseract and Whisper** read English text in images and transcribe English recordings up to five minutes long. Check the results before using them.

Local projects, uploads, models and keys stay in `data/` or local environment files. Keep those files private. See [.env.example](.env.example) for optional hosted AI settings.

## Development

Use `npm run dev` for development, `npm run typecheck` to check types and `npm test` for unit tests. After building, run `npm run test:e2e` with Microsoft Edge installed for browser tests.
