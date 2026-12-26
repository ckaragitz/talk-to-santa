# Santa is listening

A video call with Santa for a very young child. He is a real-time 3D character who listens, talks, laughs, drinks cocoa, wraps presents, rings bells, checks his Nice List, reads from a big story book, and is interrupted by elves. His mind is a [Claude Managed Agent](https://platform.claude.com/docs/en/managed-agents/overview) and his voice is ElevenLabs.

Children can touch the screen, too. Every tap makes gold dust and a small bell, Santa picks up whatever is tapped on his desk, Rudolph's nose lights up under a finger, and now and then it snows right in Santa's room.

Anybody close to the phone can interrupt him by talking to him. His own voice from the speaker does not count, and neither does the chatter of a party: he measures how loud the room is while the phone rings, listens for voices that stand out from it, and keeps quiet when words were plainly not for him.

## Games and the keepsake card

- **The noisy box.** A real cow, pig, horse, sheep, duck, dog, cat or owl calls from under his desk, and the child guesses who it is.
- **Freeze dance.** Santa and two elves dance to a real polka. When the music stops, everybody freezes and frost creeps over the screen.
- **Santa says.** Clap, stomp, touch your nose, fly like a reindeer. Nobody is ever out.

Ask Santa to play, or start a game from the three dots. When the call ends there is a **Christmas card** with the family and Santa side by side, to save or share. Its pictures are taken during the call, stay on the device, and are gone when the next call starts or the page is closed. **Take a picture now** under the three dots adds one of your own.

In the days after Christmas, Santa knows that it is over: he is home by the fire and asks about the new toys.

## How a call works

1. A grown-up opens the site, types the North Pole secret code (or taps a family link), and taps **Ring now**. The browser's camera and microphone questions appear now, not in front of the child.
2. The device rings. The child taps the big green button.
3. Santa laughs and says hello. If nobody told him the child's name, he asks who is calling and remembers it on that device.
4. Small hands tap everything, so hanging up and the grown-up menu both need a long press.

**Set up for your child** is optional: a first name, how to say it, what Santa brought, the wish list (typed or from a photo), and anything else worth knowing. It stays in that browser and is sent only when a call starts. Wishes are remembered but never promised.

**Send the family link** on the start screen copies a link that opens straight to **Ring now**, with no code to type. Anyone who has the link can call, so send it only to people you would give the code to. The code sits after the `#`, which browsers do not send to servers.

Hold the **three dots** during a call to whisper to Santa, start a game or a scene, switch between phone, iPad, computer and full screen, turn on captions, or have him say goodbye.

## Put it online with Vercel

1. Import this repository in Vercel. `vercel.json` already holds the build settings.
2. Add these under **Settings > Environment Variables**, then redeploy:

   | Name | What it is |
   | --- | --- |
   | `ANTHROPIC_API_KEY` | A Claude Console key |
   | `ELEVENLABS_API_KEY` | An ElevenLabs key with access to voices, text to speech and speech to text |
   | `FAMILY_CODE` | The words your family types. At least 8 letters or numbers |

3. Add your domain under **Settings > Domains**.
4. Open the site and ring once yourself. The first call creates Santa in your Claude Console, so it takes a few seconds longer.

When `agents/santa.md` changes, the next call after a deploy updates him in place.

**His voice:** the app uses the ElevenLabs voice named `Santa Claus deep (talk-to-santa)`, then `Santa Claus (talk-to-santa)`, then any other voice with "Santa" in its name, then a stock older voice. Set `SANTA_VOICE_ID` to choose one yourself. If your ElevenLabs plan allows more than three requests at once, set `VOICE_LINES` to match. To design a new voice, put the ElevenLabs key in a `.env` file (see `.env.example`) and run:

```bash
npm run setup -- voice
```

### Or with Google Cloud Run

```bash
gcloud run deploy santa --source . --allow-unauthenticated --set-secrets ANTHROPIC_API_KEY=anthropic:latest,ELEVENLABS_API_KEY=elevenlabs:latest,FAMILY_CODE=family-code:latest
```

## What stops a stranger from running up a bill

There is no database. These limits work together:

- **The North Pole secret code.** Nothing that costs money runs without it. It is asked for on every visit; a signed cookie lasts until the browser closes, three hours at most. Wrong guesses are slowed down; right ones never count against you. Changing `FAMILY_CODE` signs everyone out and turns off every family link.
- **A dollar limit on every call,** `CALL_BUDGET_CENTS` (150 = $1.50), enforced by Anthropic on Claude usage. Santa says goodbye when it is reached.
- **A daily limit,** `CALLS_PER_DAY` (25), counted from Anthropic's own list of sessions, and a separate one for reading wish lists from photos, `PHOTOS_PER_DAY` (20).
- **A time limit,** `CALL_MINUTES` (20).
- Short-lived signed tokens for each call, and simple request limits.

ElevenLabs usage is not covered by the dollar limit, so set a usage limit on that key in ElevenLabs as well.

## How Santa stays Santa

- `agents/santa.md` is his whole character: what he talks about, what he never does, and how he turns everything else back to Christmas.
- He has no tools and no internet access. He acts through stage cues such as `[cocoa]` written into his lines, because a tool call would add a pause before he speaks.
- What the child says is wrapped so it cannot pose as an instruction.
- `server/guard.ts` checks every sentence before it is voiced and replaces anything that should not reach a small child.
- Anthropic and ElevenLabs process the conversation under your accounts, and Managed Agents keeps session history until it is deleted. On Vercel a daily timer calls `/api/tidy`, which deletes this app's calls once they are a day old. On another host, call that address once a day yourself.
- Santa can see. During a call, a small still from the camera (at most 512 pixels, no video) goes to Claude with a turn when the picture has changed, so he can cheer for a toy or a drawing. The switch on the start screen or the camera button turns this off. On a device with two cameras, the round arrows on her own picture flip to the other one, so she can show him her presents. He is told never to remark on people, clothes or the room.

## Work on it

```bash
npm ci
npm run dev                              # needs a .env file
npm test                                 # no keys needed
npm run build
node --import tsx scripts/pretend.ts     # the whole app with stand-in words and voice, no keys
```

| Where | What |
| --- | --- |
| `agents/`, `environments/`, `scripts/setup.ts` | Santa's definition, and an optional script that creates him and his voice by hand |
| `server/` | The gate, the agent bridge, the voice, the safety check |
| `src/call/` | Listening, speaking and turn-taking |
| `src/santa/` | The 3D Santa: skin, hair, cloth, hands, props, elves, lip sync |
| `tools/assets/` | The Python scripts that build his model, the animals, the dance music and the frost |
| `tools/door.py`, `tools/card.py` | The front door and the Christmas card, rendered with Blender |

## Credits

Face shapes from [ICT-FaceKit](https://github.com/ICT-VGL/ICT-FaceKit) (MIT). Body base mesh from [MakeHuman](https://github.com/makehumancommunity/makehuman) (CC0). Room lighting and fabric textures from [Poly Haven](https://polyhaven.com) (CC0). "Jingle Bells" is in the public domain. Santa's likeness is invented and is not based on any real person.
