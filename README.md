# Clawd Buddy

![Clawd standing on the message box, thinking, reading, writing code, running commands, searching the web, celebrating, compacting and napping](assets/clawd.gif)

*Drawn from the mod's own animation code, with example numbers.*

A little animated Clawd who stands on top of the message box in the Claude desktop app and acts out what Claude is doing. Click him to compact the chat.

This is a fan-made mod. It is not made or endorsed by Anthropic.

## What he does

- **Acts things out:** thinking, reading, typing, writing, searching the web, running commands, lifting weights while helpers run, celebrating, and napping when nothing happens for a while.
- **Compacts on a click:** click him to compact the chat. While Claude is working, he asks you to wait.
- **Rates the context:** a badge from S (fresh) to F (full). It is an estimate based only on how full the context is.
- **Shows your usage:** how much of your 5-hour and weekly limits is used, and how long until the 5-hour one resets, when Claude reports it. Point at the figures for both reset times. Click the figures and press Enter to see the full usage card.
- **Asks for a clean-up:** holds up a "Compact me?" sign when the rating drops to a C.
- **Feels the cold:** turns blue, shivers and says "❄ Cold" when Claude's cache of the chat has expired, so the next message uses more of your limit than usual. In a long chat, "☀ Warm 52m" shows how long you have, from the full hour down, and turns to a blue "❄ Cold in 5m" for the last five minutes. Click it to keep the chat warm for another hour; that uses a little of your limit. Point at it, or type `/clawd help`, to see what to do. `/clawd warm` has him do it by himself.
- **Makes room:** stands beside your stats while background work runs, so the app's line about it stays readable.
- **Goes for a stroll:** walks along the message box and back when Claude is idle, or curls up and rolls.
- **Keeps himself busy:** juggles, sips coffee, dances, plays with a yo-yo, blows bubbles, stretches, skateboards, chases a butterfly, fishes, throws a paper plane or flies a jetpack.

![Clawd juggling, drinking coffee, dancing, playing with a yo-yo, blowing bubbles, stretching, skateboarding, chasing a butterfly, fishing, throwing a paper plane, flying a jetpack and rolling](assets/tricks.gif)

He hides while Claude is asking you something, because the app clears that spot.

## Install

You need [Git](https://git-scm.com) and the Claude desktop app. He appears in the Code tab. He has only been tried on Windows.

Windows (PowerShell):

```powershell
git clone https://github.com/nofro/clawd-buddy "$HOME\.claude\skills\clawd-buddy"
```

macOS or Linux:

```sh
git clone https://github.com/nofro/clawd-buddy ~/.claude/skills/clawd-buddy
```

Then quit Claude fully and open it again.

To update him, run `git pull` in that folder and restart Claude. To remove him, delete the folder.

## Commands

Type `/clawd` to see every option and what is on. The on/off ones switch each time you type them, or take `on` or `off`.

| Command | What it changes |
| --- | --- |
| `/clawd help` | What "Cold" means, and what to do in this chat right now |
| `/clawd small`, `medium`, `large` | His size |
| `/clawd color <name>` | `orange`, `blue`, `purple`, `neon`, `green`, `pink`, `gold`, `gray` |
| `/clawd hat <name>` | `none`, `auto` (follows the holidays), `santa`, `pumpkin`, `party`, `wizard` |
| `/clawd glasses` | Sunglasses |
| `/clawd quality` | The context rating |
| `/clawd usage` | The 5-hour and weekly usage |
| `/clawd cold` | How long a long chat stays warm, and "Cold" once it is not |
| `/clawd warm` | Keeps a long chat warm by himself, using a little of your limit each time (off at first). At most twice after each reply and 8 times a day, and not once a limit is 90% used |
| `/clawd limits` | A warning at 90% of a limit, shown when usage is hidden |
| `/clawd sign` | The "Compact me?" sign |
| `/clawd stroll` | Walks along the message box when idle |
| `/clawd tricks` | Juggling, fishing and his other tricks when idle |
| `/clawd play <name>` | Does one right away: `walk`, `roll`, `juggle`, `coffee`, `dance`, `yoyo`, `bubbles`, `stretch`, `skateboard`, `butterfly`, `fishing`, `plane`, `jetpack` |
| `/clawd actions` | The hard hat, globe and party popper |
| `/clawd alert` | A wave when a task of a minute or more ends while you are away |
| `/clawd sound` | A soft chime when such a task ends |
| `/clawd pad` | The blank space he keeps under the last message |

## Hats and colors

![Clawd in a Santa hat, wizard hat, party hat and pumpkin, and in neon with sunglasses, pink, gold and gray](assets/looks.gif)

Mix any hat with any color, for example `/clawd hat wizard` and `/clawd color blue`.

## Credits and license

His poses, their timings and the pose logic are adapted from [Token Optimizer](https://github.com/alexgreensh/token-optimizer) by Alex Greenshpun, under the PolyForm Noncommercial License 1.0.0. Noncommercial use only. Keep [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md) with any copy you share.
