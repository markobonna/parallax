# Meta Global AI Developer Hackathon — winner demo transcripts

Source: https://dev.meta.ai/resources/blog/meet-the-winners-of-the-meta-global-ai-developer-hackathon

Retrieved: December 2, 2026 (America/Los_Angeles)

14 winner projects are listed on the page, and each one links a YouTube demo. Transcripts were taken from YouTube captions (English official captions when present, otherwise English auto-generated captions). Auto-generated captions may contain speech-recognition errors; the wording below is not edited to “correct” them. Repeated overlapping caption lines were deduplicated, and `[music]` markers were removed from the spoken text.

## Index

1. [ControlAnything](#controlanything) — 1st place, Indie track
2. [Gatekeeper](#gatekeeper) — 2nd place, Indie track
3. [BasementReady](#basementready) — 3rd place, Indie track
4. [Nemesis](#nemesis) — 4th place, Indie track
5. [Video2URDF](#video2urdf) — 5th place, Indie track
6. [Punchwalk](#punchwalk) — 1st place, Startup track
7. [Formwright](#formwright) — 2nd place, Startup track *(almost no spoken captions)*
8. [ORCA](#orca) — 3rd place, Startup track
9. [Voluma](#voluma) — 4th place, Startup track
10. [Glimmer Scope](#glimmer-scope) — 5th place, Startup track
11. [Playtest Agent](#playtest-agent) — Most viral project, Bonus award
12. [Tessa](#tessa) — Best build on open weights, Bonus award
13. [oqed](#oqed) — Best agentic use-case, Bonus award
14. [Synthexis](#synthexis) — Best creative build, Bonus award

## ControlAnything

- **Prize / category:** 1st place, Indie track
- **Team:** Bektour
- **Video:** [ControlAnything: point at any device in Quest 3, ask, and Meta's Muse writes the connection](https://www.youtube.com/watch?v=hIwSHZT-eoQ)
- **GitHub:** https://github.com/Apolotary/controlanything
- Captions: auto-generated captions (en).

### Transcript

This is my real finger touching water on my laptop screen. A minute ago the code for a gym didn't exist. Extended reality makes interaction more natural and gives data richer context. But my physical tools still can't talk to XR. So I built control anything. I pick any device my laptop can reach, say what my hand should do, and Muse writes a connection.

Here's how it works on Quest 3 meta segment anything model outlines the objects around me. I pinch one and ask. A server on my laptop hands a request to a Muse agent plus real tools, terminal files, deploy, and test. First a connector writes it, tests it on device, and fixes what fails. Then sends back controls for that device, knobs, keys, pass, or a hand program. Here's a quick demo. I built in visual scene.

Some outlines my desk and I pinch my laptop to tag it. In control mode nothing is wired, so I ask I want to control the water. The Muse agent gets to work. It's terminal on Quest 3 right next to the laptop and the Mac tells me what it's doing. It already knows where my screen is, so I just reach out. And now I can touch the water. Control anything also works with third-party apps.

I ask Muse to scroll Instagram reels when I swipe and writes a connector that presses keys on my Mac. And of course control anything works with hardware. Here Muse writes a USB MIDI connector for my synthesizer and I can play it with keys and knobs in AR. I can also control robotics. Over Bluetooth I connect to a mobile gimbal and it pans and tilts as I move my head.

Control anything also lets physical objects control virtual ones. Here I show a virtual avatar a real object. Muse Park writes this action and Muse image paints a sticker. Every demo can also be training data. Video, head, and hand poses exported for physical AI. This wouldn't be possible without Meta. Quest 3 hand tracking 7.1, Muse Park, and Muse voice Transcribe. Every AI model it calls is metas.

Thanks for watching. Control anything is open source, try it with a quest or just phone or webcam.

---

## Gatekeeper

- **Prize / category:** 2nd place, Indie track
- **Team:** Linus Baumberger
- **Video:** [Gatekeeper: every npm package, read before it runs (Meta AI Hackathon)](https://www.youtube.com/watch?v=gM_wsjJBctM)
- **GitHub:** https://github.com/lb2002/gatekeeper
- Captions: auto-generated captions (en).

### Transcript

I built everything you will see this week on my own with Meta's models. You and now your AI agent too run NPM install every day and trust whatever comes down. This one came with a fake job interview. One command and your cloud keys are gone. A harmless replica of a real campaign from this week. No scanner catches it because the package itself contains no malicious code.

The payload sits in a private package that only the victim can download. Nobody can read it, but you can see that it's missing. So, I built Gatekeeper. It reads every new NPM release about a minute after it's out and never runs a line of it. Anything suspicious goes to Meta's model. Muse bark open judges every flag and must cite the exact lines. Muse bark gives a second opinion.

Our cases go to a Muse agent that investigates like an analyst and my own findings from Lama Guard 30 times smaller nearly matches them. Try that agent on any package right now, no account needed. Then, I ran it live on the real NPM. 48 packages it flagged are now confirmed malware. Every one of those releases flagged before anyone reported it.

A median of 14 hours ahead and more than a day before the public databases. GitHub confirmed this one 90 minutes after my flag and NPM took it down. Another, it reported to OpenSSF on its own within 15 minutes and the maintainers approved. Why should you believe me? You don't have to. Every flag is anchored in Bitcoin before anyone confirms it. So, anyone can check that I was first and it doesn't hide its mistakes.

The live page lists every package it missed. On your own machine, Gatekeeper sits in front of NPM. Same command. Muse glimmer and open model reads it right here on the laptop before anything run. Blocked. It even flags the hidden node telling AI reviewers the package is safe. The attacker gets nothing. And in our tests, this laptop model caught more malware than the cloud models. And your AI agent?

Muse code read this package and refused on its own. Even told security had signed off. Not every agent reads first. Gatekeeper protects the ones that don't. Gatekeeper. Every package read before it runs. One command to install, no account needed, no key, no GPU, open source and free today.

---

## BasementReady

- **Prize / category:** 3rd place, Indie track
- **Team:** David Barry
- **Video:** [Basement Ready: could your basement be a home? (Meta AI Developer Hackathon)](https://www.youtube.com/watch?v=mFCAcvSXj48)
- **GitHub:** https://github.com/Dbar2/basement-ready
- Captions: auto-generated captions (en).

### Transcript

This is a real basement in Ontario. Its owner wants to know one thing. Could it become a second home for a parent, for a grown kid, or a rental that helps with the mortgage? Normally, getting that answer means building codes, fire rules, measurements, designers, and thousands of dollars in drawings before you even know if it can work. With Basement Ready, you start by filming one slow walk-through on your phone.

Meta's SAM 3.1 finds the windows, the stairs, the ducts, and the beams frame by frame. Map Anything turns that ordinary video into a measured 3D model. No lidar, no special gear. And Muse Wonder watches the whole take, so nothing gets missed. Then, Muse Spark checks what it found against Ontario's building code, and the answer comes first. Yes, but not as it is, or yes, after a few fixes.

Every fix is marked right on the measured plan with a rough cost, the rule behind it, and the grants and credits that could help pay for it. But, a phone video isn't a tape measure. So, the plan is yours to check. If a wall looks off, drag it. Or, just type the number. The plan updates, the code checks run again, and the cost follows.

It's one model of your basement from the scan all the way to the drawings, so everything stays in sync. Now, design it. Pick a layout that keeps the stairs, the furnace, and the windows right where they really are, and walk around it in 3D. Muse Image restyles your own photos in the look you choose, so you see your basement. Then, build it.

Basement Ready drafts the permit drawings and fills in the forms from your scan. And, it's honest about what's left, the few measurements and signatures that only you or a designer can give. It even lines up registered designers and trades to ask for quotes. Under the hood, Meta's models see, measure, and reason. And, Plain Code checks every rule, every dimension, and every dollar, so nothing is made up.

It screens, the city decides. Basement Ready turns an uncertain basement into a plan you can actually build. Try it at basementready.com.

---

## Nemesis

- **Prize / category:** 4th place, Indie track
- **Team:** Aurora (Divyansh Agrawal)
- **Video:** [Nemesis: Autonomous Real-to-Sim Robot Hardening with Meta Muse & PPO](https://www.youtube.com/watch?v=JirwnL-4Ed8)
- **GitHub:** https://github.com/divagr18/nemesis
- Captions: auto-generated captions (en).

### Transcript

This is Nemesis, a real-to-sim robotics and reinforcement learning platform powered by Meta's Muse lineup and SAM 3.1. It finds situations that make a robot fail and then retrains it until it doesn't. Now, it works across both quadrupeds and humanoids and that's a full suite of testing modes. Break it, you versus Muse, live deployment, autopilot, and playground.

I will talk through all of these later, but let's start with break it. Say an attack out loud or type it in. Something like, let's say 110 N shove from the right for half a second. Muse 1.0 turns your words into real physics and kicks off MuJoCo simulation runs. And as you can see, the current robots take the hit and fall right over.

Now, we get Muse to kick off PPO and retrain the robot's policies in an accelerated simulation. Before deploying a new version live, Muse runs regression tests to make sure that the robot recovers without messing up the normal walk. Once it passes, Muse deploys a new checkpoint live. As you can see here, Muse Spark explains exactly how the robot fixed its balance. This works on humanoids as well.

And you can run the whole Muse lineup locally on a single GPU using Muse Glimmer, the open weights model. Now, for real-to-sim testing, all you do is just upload a photo. SAM 3.1 segments the steps. Muse estimates the surface grip and builds a 3D simulation out of it. You can also build full routes from icy steps to a driveway and watch the Muse trained policy clear the entire path.

In you versus Muse, you go head-to-head against Muse and you see who can break the robot with the smallest, most realistic change. There's an easy mode and a hard mode and multiple rounds. No matter who wins, the robot learns from every attempt. Next up is deployment.

You tell Muse where the robot will work, like a hospital with polished corridors and guard, and Muse automatically generates all the hazards that it might face on the job, test the robot against each single one, and write up like a readiness report of sorts.

Then there's autopilot where you give it a situation, and Muse works completely on its own, continuously coming up with failure ideas, testing them in simulation, and hunting down edge cases without any human input. And finally in the playground, you can test the trained robots live in your browser against real-time physics.

As you can see, the original model drops instantly from a push, but the Muse trained model survives the impact and keeps walking. You can test all of these features out live at nemesis.divaga.com.

---

## Video2URDF

- **Prize / category:** 5th place, Indie track
- **Team:** Joshua KIM
- **Video:** [Video2URDF: one phone video in, a measured URDF out (Meta Global AI Developer Hackathon 2026)](https://www.youtube.com/watch?v=aK_csSIU24c)
- **GitHub:** https://github.com/SungHyunC/video2urdf
- Captions: auto-generated captions (en).

### Transcript

Robots need simulations model of the object they handle and people build them by hand. Video 2 RDF measures them from the computer video and the robot can use them right away. I filmed the object with a film with a movie no markers, no card, no larger gives measures depth. New Sparks watch the pipeline as an agent. It watch the video prompts M3.1 with nouns picked up either and just sees what it sees.

For this desk lamp it does support lever moves. Miracle replace the models from the phone cameras and covers 95% of the lid 309 by 205 mm against the spec of 304 by 212. Why not just ask an AI as plainly the same Sparks because of Memphis back but then it funds of 19 in it hinges can open as far as the video shows and it gives every drawer the same travel. Which holes is measures them?

Sparks sees it on work on a microwave it has never seen it first model one one. A drawer twice to pick a new body. It watch the replay track the floor and the body the second time and repeat. Now the drawer swing on a vertical hinge where the real one is. This microwave size in the shelf it back was never filmed the front is measured the body of body adapts to 334 to 387 mm.

New Sparks recognize the Samsung 23 air and puts it at 365 levered on Snik. A prop push at the back stops on it. Measures meshes have the right size but looks like blobs. Though Sparks names the object and reverse it from clean parts. Three metal motors prop push and the video picks. For a cup object Sam's 3D object builds a realistic mesh placed up by our lighter depths.

The phone does points alike half a meter millimeter from it at the medium. Miracle of Franka pantograph to measure drawer by its handle. Who is out 200 mm and pushes back with the cabinet colliding. This also opens and shuts the microwave door and carries the mule mouse. Spark touches, mashes, joint friction is measured where a part is standalone.

On the RBO motion capture benchmark, laptops and books get a medium hinge access error under 2° under 3 on open weights box list your view. Your diff doctor checks the motors you already have against the video, pre-injected bugs, and a joint log with its signs flipped over.

Every motor is called a meta motor and it runs end to end on open weights Muse Spark open or Muse Glimmer on our own GPU reproduced from a fresh clone. Everything is in the browser with your diff downloads and every step the agents took. One video in, a motor robot can use out.

---

## Punchwalk

- **Prize / category:** 1st place, Startup track
- **Team:** Consai (Luciano Bogomolni)
- **Video:** [(Consai) - Punchwalk](https://www.youtube.com/watch?v=NBY_h07xsII)
- **GitHub:** https://github.com/lucianobogo/punchwalk
- Captions: official captions (en).

### Transcript

I grew up in a construction family. Every job ends with a punch list: the defects left to fix before the final payment. Someone walks to the site with blue tape and a notepad and then spends hours typing it up. Punchwalk turns that walk into a punch list I wear Ray-Ban Meta Glasses. Say what's wrong and point when it's subtle.

Here's that walk uploaded live. Muse Voice Transcribe hears what I said and when. SAM 3.1 follows my hand to the spot. Punchwalk lines the two up and Muse Spark Open, running on Baseten writes up each item. So here's the project managers punch list for the whole unit. Seven to do. Three of them flagged for a look. And you can filter by trade, severity or room.

Every item comes with its own proof: the photo, the exact second of video, and my own words. Spark Open finds a defect. SAM 3.1 draws the red outline and Spark checks it. And the blue dot is where I pointed. The play button jumps to the second I said it, so nobody has to watch the whole walk.

Every trade, like the painter or electrician, gets its own list. Here's the painter’s exactly as it'll go out, with a link to each items’ video one tap and it's in the Slack. After each walk, verified items go out on their own. Then the re-walk. After the fixes, I walked the unit again and say what's done and fixed and what's still there. Punchwalk checks each update against the original photo and signs off seven.

As a test, I said the stove top was fixed. It wasn't, and it caught that, same burn before and after. So it waits for a human instead of closing. So this entire video was processed with three Meta models and every reasoning step runs on open weights. Muse Spark Open on Baseten, which we could also host ourselves on our labeled walks.

It found 12 of 12 defects, got every trade and room right, and caught both false “fixed” claims. This 105 second walk became a punch list in under five minutes, not hours, for only about $0.54. Built from scratch during the hackathon. Try at punchwalk.fly.dev Thank you.

---

## Formwright

- **Prize / category:** 2nd place, Startup track
- **Team:** Roman Fomin
- **Video:** [Formwright - From sentence to device](https://www.youtube.com/watch?v=yIW7dZEq8gQ)
- **GitHub:** https://github.com/Romanok2805/formwright
- Captions: auto-generated captions (en). The auto-generated captions are almost entirely [music] markers, so there is no full spoken transcript. Spoken words found in the captions: "Oh.".

### Transcript

Oh.

---

## ORCA

- **Prize / category:** 3rd place, Startup track
- **Team:** IssueLab (Dodzi Agbenorku)
- **Video:** [ORCA: Coordinate BIM Models with confidence](https://www.youtube.com/watch?v=hoYnbPvhq0M)
- **GitHub:** https://github.com/IssueLab-Inc/ORCA
- Captions: official captions (en-US).

### Transcript

Today, most construction projects begin as 3D models, created by different teams. Architects design the spaces. Engineers design the structure, mechanical systems and plumbing. Individually, everything works. But bring those designs together, and problems emerge. Different elements occupy the same space. They collide. These are clashes. And the later they're discovered, the more expensive they become to fix.

We’ve sat in those meetings: days finding them, and longer fixing them. So we built ORCA. Let’s show you around. First, let’s see how quickly ORCA can go from opening the models, running the default checks, to proposing a fix. It observes every part against every other, 464 clashes in a few seconds, each numbered, along with a descriptive title.

The first clash is an air duct running straight through the main steel beam. The proposal is in, shown in place. Before we accept, we can ask ORCA to show it built: Muse Image paints the fix, Muse Wonder checks it, and the model’s own lines over the picture show it matches. This looks good, so we accept it. Only then does ORCA apply it: the model itself changes, ready to download with a report for each team.

Our first clash was an obvious one. Most aren’t, and many aren’t real at all. That’s where triage comes in: Muse Spark Open, Meta’s open-weights model, reads every one and finds the few that need a fix. Here, as in every run, you can see the reasoning behind each decision. Workings draws it live, with a lane for whoever asked, each Muse model, and ORCA’s checks.

with a lane for whoever asked, each Muse model, and ORCA’s checks. Triage is done: every clash is sorted, and we know which ones need a fix. Pick one, and the panel shows it from several angles, with what each part is and how far they overlap. Muse Spark reads all of it, pictures and numbers, and proposes a real change to the design.

You can also switch to the Insights tab and see even more information about the breakdown of clashes and suggested root causes and patterns across the group of models. There’s so much more. Including fixing several clashes at once. Setting requirements, to govern every fix.

Manual IFC edits, PDF reports with BCF exports, filter by any property and talk to it with Muse Voice Transcribe, like: "Filter by distribution system", or let your own agent, like Muse Code, run whole workflows, for example, checking against a safety spec. oh, And ORCA handles STEP files just as easily as standard construction models, with more formats coming soon. And that's ORCA today!

Coordinated engineering at machine speed!

---

## Voluma

- **Prize / category:** 4th place, Startup track
- **Team:** Voluma Bio (Jimmy Yao and Andrew Tang)
- **Video:** [Voluma Demo: Meta Hackathon](https://www.youtube.com/watch?v=qKdEp_oNrdA)
- **GitHub:** https://github.com/voluma-bio/voluma
- Captions: auto-generated captions (en).

### Transcript

Osteoarthritis, or OA, affects nearly 600 million people worldwide, and there's still no drug that cures it. New drugs are first tested in mice, where micro CT scans can show what the disease does to the bone. Today, labs segment, analyze, and measure these scans by hand, which is slow, subjective, and hard to compare. Dr.

Yao's lab at the University of Rochester found two simple bone ratios to track OA severity, but again, measuring them by hand takes hours and expensive software. My name is Andrew, and together with my co-founder Jimmy, we built Volumetric to automate this exact process. AI agents on Meta's models run the lab's methods over micro CT scans and record the evidence for every single measurement.

After the researcher uploads a scan to Volumetric and selects a workflow, a main agent on Muse Wonder plans the run and hands the steps to up to four worker agents, each in its own sandbox. They segment the femur and the tibia of the leg with SAM 3.1, orient the tibia correctly, find the tibial growth plate, place landmarks, and finally measure. To find the tibial growth plate, we fine-tune SAM 3.1.

This is the hardest step for the model and the human researcher, so fine-tuning SAM 3.1 was necessary for the most accurate results. At each step, an agent also reviews the findings to verify correctness. When the workflow finally completes, Volumetric marks the steps that require human review alongside the calculated final measurements.

A researcher can click into each review item to see exactly where AI is unsure, and they can also annotate the scan to point out areas of interest.

---

## Glimmer Scope

- **Prize / category:** 5th place, Startup track
- **Team:** Kroonen AI (Robin Kroonen)
- **Video:** [Glimmer Scope: steering Muse Glimmer 30B from the inside](https://www.youtube.com/watch?v=6krusrrYQls)
- **GitHub:** https://github.com/kroonen-ai/glimmer-scope
- Captions: auto-generated captions (en).

### Transcript

This is the inside of Muse Glimmer 30B. And this is me turning one of its ideas up. I'm Robin Cronin from Cronin AI. Everything here was built during the hackathon starting October 28th. Glimmer scope and nine sparse auto encoders. Today you work with a model from the outside. You prompt it and hope or fine-tune it for days. Glimmer scope lets you see the ideas inside Glimmer and set them like dials.

And let's safety teams audit what's in there. Glimmer's weights are open so I trained sparse auto encoders on nine of its layers. Each one splits a layer into 65,536 features. Take this one at layer 24. Here's where it fires and here's Muse Spark naming it live. Every feature that fires is named like this. 519,383 of them. Then came more than 170,000 steering tests with Muse Spark as the judge. Turn a feature up.

Does Glimmer move toward it and still make sense? Then I linked features from layer to layer by how they fire together. This is the atlas. Every dot is a feature and every sheet is a layer. Here's our ocean feature where it starts, where it splits and where it merges. 43% of features run through all nine layers. That's Glimmer's backbone. Features that steer become dials. Same question. Turn the ocean up.

And the weekend moves underwater. Mix pirate captain with British and you get a very British pirate. No prompt, no fine-tuning. Here's what I found. Steering works best in the middle of the network. About one in 10 tested features steer cleanly at layers 21 to 27 against one to 4% at the edges. And the characters Glimmer can play live at every depth. Most of all at layer 24. 19 out of 28.

Some findings could be upsetting. So we filter them with safe browsing. The code is on GitHub. The nine sparse autoencoders are on hugging face, and you can steer Glimmer yourself in the space. Glimmer scope by Croonen AI.

---

## Playtest Agent

- **Prize / category:** Most viral project, Bonus award
- **Team:** Adrian Ferguson
- **Video:** [Playtest Agent](https://www.youtube.com/watch?v=hLbbVzsB0ao)
- **GitHub:** https://github.com/Midknight56/playtest-agent
- Captions: auto-generated captions (en).

### Transcript

Existing games are test inputs. This week I built play test agent and its test game Cave Currier. The agent plays from screenshots and files bug reports. Slay the Spire 2 our copy. We set up this room with the console and an unofficial input mod. We did not name the bug.

The relic should heal once per unknown room. Health goes 56, 61, 66 in one room. At step 18 the agent reports two heals.

This is a scripted replay the same clicks with no agent playing. Muse Spark the judge read both replays and said yes. A later patch note names this bug. Muse wonder wrote a patch on its second try a mod on our copy. Health stops at 61. The normal checks held not compared with mega crits fix. This time the first live run found it. The first find took 11 hunts. We chose this room and seed after eight misses.

Same room five more blind runs four filed it three confirmed after a replay fix two false reports neither confirmed this room only. Three reports here one true two false one false report past replay and the judge because our tool dropped a key press. We fixed the tool after. A pass is not proof. For solo game developers it plays a build and files reports. The tool replays the saved inputs twice.

A judge model reads the evidence. This sample is our test game with planted bugs. It opens without an API key. A public chess game others had reported some of these bugs. The agent was not told.

A rook jumps over a pawn an illegal move. The agent filed a report. An older public report names the same bug. It repeated in two fresh replays and the judge checked both. The model wrote a patch. The saved actions no longer showed this bug. The fixed build passed the move checks. Each fix is a separate build. A bishop captures the king. We found no public report of this. That does not mean none exists.

The hunt missed an unsafe king move. This is not a full chess audit. A second test game, three of five planted bugs confirmed. One false report confirmed. It said far spikes hurt, but it touched them. One false report confirmed. It blamed a gem, but spikes did it. Play test agent, a second pass through your game with evidence for the developer.

---

## Tessa

- **Prize / category:** Best build on open weights, Bonus award
- **Team:** Rushikesh Barve
- **Video:** [I taught an AI to hunt for planets and it found 8 candidates in 8 days](https://www.youtube.com/watch?v=D6WHNySGhhU)
- **GitHub:** https://github.com/Rishi943/tessa
- Captions: auto-generated captions (en).

### Transcript

Have you ever looked up at the night sky and wondered how many of those stars have planets of their own? Our galaxy holds hundreds of billions of stars and most of them likely have at least one planet. But planets give off no light of their own. From here, they're invisible. There is a way to see them. When a planet crosses in front of its star, the star dims just a little.

NASA's Tess telescope has watched almost the whole sky, but the dips are faint, most are fakes, and too few people can check them. So, I built Tess A. She has searched 76,000 stars and found eight planet candidates, each with a case file anyone can read. Here's one live on my laptop. Tess A tries over 200,000 orbits and finds a dip every day and a half.

It clears the bar set by searching the light flipped upside down where any dip can only be noise. Most dips aren't planets. They're imposters, two stars eclipsing, star spots, or a neighbor's light. Good checks for each. To rank the survivors, I trained an XGBoost model. It scores this one low. On its own, it would have thrown this planet away. But Tess A doesn't stop there. She investigates.

The call goes to Muse Glimmer, which I fine-tuned on investigations written by Muse Spark Open. Glimmer reads the evidence, decides which measurements it needs, calls those tools itself, and writes a case file with its reasons. Its verdict, a planet about three times the size of Earth. Then comes Triceratops, which I made 10 times faster without losing any accuracy. It asks, could anything else make this dip?

Like one of 300 nearby stars. Here, the chance of a false alarm is under 1%. So, how accurate is Tessa? I tested her on 579 past test signals with known answers. When Tessa says planet, she's right 92% of the time. And on the signals both were tested on, she raised fewer than half the false alarms of NASA's Exo-miner plus plus. Anyone can join in at tessa.braveai.solutions.

Search a star in your browser, and if a dip clears the bar, I'll run the rest of the checks myself. Questions? Ask Tessa's guide built on Muse Spark. That's the star we just followed, 200 light-years away. TESS will watch it again in April. If the dip comes back on time, it's one step closer to being a planet.

---

## oqed

- **Prize / category:** Best agentic use-case, Bonus award
- **Team:** Ignacio Searles
- **Video:** [oqed demo](https://www.youtube.com/watch?v=IcxOSpjkJts)
- **GitHub:** https://github.com/IgnacioSearles/oqed
- Captions: auto-generated captions (en).

### Transcript

So, this is OQED. It makes C and C++ faster than O3, and proves it's still correct when it can. On C lib, compression got 17% faster, same output, and I didn't touch the source. You just build with a different compiler. It's just one command. OQED builds the project, runs it, and profiles it. Turns out 88% of C lib's time is in just one function, longest match. Then Muse starts writing assembly for it.

Lots of tries in parallel. Most of them are wrong, though. They don't assemble, they crash, or they write a different file. That's fine. Every failure goes back to the model with the reason. Here's that same run in the UI. Every tile is a function, sized by how much of the CPU it uses, and you can watch the search move through the hot code. Each red flash is a wrong candidate getting caught.

Inside longest match, every candidate goes through the same funnel. It has to assemble, follow the ABI, pass the project's tests, and actually beat the C build timed side by side. When the search gets stuck, Muse wonder metal's reasoning model gets the whole history. Its idea was to start the next hash chain load while still checking the current match, and that one won.

For small functions, it goes one step further and actually proves it. This one counts leading zeros the long way, and both compilers give you 18 instructions. Muse barked notice it's just one instruction. Symbolic execution and C free check it's the same for every possible input, and it's 6.5 times faster. Wrong ideas get caught with the exact same input that breaks them. Using it is just a simple compiler swap.

OQEDCC rechecks every entry against your source on each build, and falls back to see if anything changed. On protobuf C, size and a message goes from 33 to 21 nanoseconds. Same bytes out. This is every win across all the runs. Proven once first. The bigger numbers are single functions. Whole programs gain less and that's the number that really matters. On real libraries, protobuf C got 27 to 32% faster.

C level 17%, C JSON and level DB a few percent faster. Honestly, it won't beat a better algorithm. It's the last few percent and the checkers what makes it safe. And that's OQD both with Muse Spark and Muse Wonder on the meta model API.

---

## Synthexis

- **Prize / category:** Best creative build, Bonus award
- **Team:** Team Synthexis (Noa Katana)
- **Video:** [Synthexis Showcase (Meta AI Hackathon)](https://www.youtube.com/watch?v=EbNaVOHnnvo)
- **GitHub:** https://github.com/smashburger-dev/synthexis
- Captions: auto-generated captions (en).

### Transcript

My name is Noah. Welcome to my first ever hackathon, and this is in Texas.

So let's take a look at this example of the project. I have this interlude right here. And I want to use this plugin right here to fill out the space. Go into the chat and I'll type when I pinch and I'll just select my left hand, press enter, close the mix, and it found the mix parameter from the plugin. Press enter. Here's the suggestion. It is exactly what I want. I'll press keep. You can see it's perfectly routed.

I could change it afterwards, but it just worked fine. Let's see what happens if I pinch my fingers.

So this is in Texas from end to end. So I filmed four scripted sessions, Meta Sam 3.1 and 3D Body, labeled every frame. The bottom lane is what runs live on the Mac. Every camera frame becomes 57 signals between zero and one, and they drive routes, palm walls, and MIDI, and that's the part the FO studio records. So what did the three Meta models actually teach our own students?

Sam 3.1 masked over 45,000 frames, and those masks actually taught sex student and face student, and Sam 3 Body was able to find the hand joints MediaPipe failed. NewSpark open labeled what the plug and knobs do, as well as the first sentences that our parser learned from. The three perception students hold around four and a half million parameters together and need about 1.6 milliseconds per frame.

So this is how we utilize the students. The segmentation student separates the hands from the face from the eyes from the mouth. We use Apple Vision for the face part. We use our own hand student in case there's a plugin that has not been read out in the 887 plugins. It is able to actually label every new parameter so that it can be used in the plugin.

My favorite part is the parser hill climb because it allows for natural language to be used when routing and setting everything up. And the hill climb is so amazing because 66 of 100 sentences are exactly right and this is without the autocomplete in mind. So happy that I could participate in this hackathon. This being my first one, I learned so so much. Thank you for watching and have a great day.
