/**
 * The story of Lodestar Salvage: every scene, line and objective, in one
 * place so it can be read (and rewritten) like a script.
 *
 * Kit Marrow and Bex Tansy are salvagers chasing an old legend: a Lodestar,
 * a buried heart said to sit under Saffron Rise. Something under the city
 * yanks their airship, the Marigold, out of the sky. That pull is a siphon:
 * Ottoline Vane of Vane Lightworks has run cables through the Runnels down
 * into the Undervault to drain the Lodestar and keep Uptown lit. The drain is
 * starving the rest of the Rise (West Town's pumps fail, East Town's mills
 * turn backwards) and waking the old guardians below.
 */

/** One line of a scene: who speaks, and what they say. */
export type Line = [speaker: string, text: string];

export const KIT = 'Kit';
export const BEX = 'Bex';
export const WREN = 'Wren';
export const ROOK = 'Auntie Rook';
export const HOLLIS = 'Hollis';
export const VANE = 'Ottoline Vane';

/** The card shown in the dark before the first scene. */
export const PROLOGUE = [
  'Long ago, the old makers buried their machines and went quiet.',
  'Now salvagers dig through what they left behind: ruins full of brass, glass and guardians that never learned to sleep.',
  'Kit Marrow and Bex Tansy are chasing the oldest rumour of all: a Lodestar, a buried heart that keeps a whole city warm.',
  'The rumour points to a hill town called Saffron Rise. They are almost there.',
];

export const INTRO: Line[] = [
  [BEX, 'Kit! You in one piece? Say something!'],
  [KIT, "...Ow. Mostly. What happened? We were cruising, and then it felt like the ground grabbed us."],
  [BEX, "That's exactly what it was. Every needle on the board swung straight down, and then the port engine just died. Something under this hill pulled us in."],
  [BEX, "The Marigold's not flying anywhere today. The engine needs a new core, and I can't make one out of grass."],
  [KIT, "Saffron Rise is right up the path. I'll go find parts."],
  [BEX, "Ask around the market first. And Kit? If something under here can pull a ship down, don't go poking it with your arc gauntlet."],
  [KIT, "No promises."],
];

export const DEALER_HINT: Line[] = [
  ['Parts Dealer', "An airship engine core? Nothing I sell would last you a minute. You'd want a Graven core."],
  ['Parts Dealer', "Gravens are the old porcelain guardians in the ruins. There's a big one behind the sealed door west of the gate. Folks hear it pacing at night."],
  ['Parts Dealer', "If you find odd junk on your way, take it to Dobbin at the Rattletrap, downtown. He can turn a busted kettle into armour, somehow."],
];

export const CORE_FOUND = 'You beat the Vaultback and pried out its Graven core. It should get the Marigold flying.\n\nBut it feels oddly light in your hands.';

export const BEX_DRAINED: Line[] = [
  [BEX, "You actually got one! Hand it here, let me see..."],
  [BEX, "Huh. Kit, this core's hollow. Not broken. Drained. Something drank it dry, and not long ago either."],
  [KIT, "The Vaultback was barely awake when I found it. Like it was starving."],
  [BEX, "Same pull that dropped us, I bet. Whatever's under Saffron Rise is draining everything around it, cores and all."],
  [BEX, "If we fit this, it'll be empty again in a day. We need to find out what's doing the draining."],
  [BEX, "There was a girl from the town paper snooping round the wreck earlier. Wren something. She said she'd be in the downtown square. Start with her."],
];

export const WREN_FIRST: Line[] = [
  [WREN, "You're the salvager from the crash! Wren Calloway, the Rise Crier. Well, I am the Rise Crier. I write it, print it and throw it at doors."],
  [KIT, "Bex says you've been asking questions. So have I. Something's draining cores under this town."],
  [WREN, "I knew it! Look up the hill. Uptown hasn't had a dark night in two years, not since Vane Lightworks opened."],
  [WREN, "Meanwhile West Town's water pumps keep dying, and the East Town windmills turn backwards at night with no wind at all."],
  [WREN, "I can't prove a thing. Nobody in Uptown will talk to me, and nobody in West Town trusts a reporter."],
  [WREN, "But they might talk to you. Ask Auntie Rook in the West Town salvage yard, Hollis at the East Town mills, and... well, Ottoline Vane herself, up at the observatory."],
];

export const ROOK_TALK: Line[] = [
  [ROOK, "Another digger, eh? Mind the cats. And the possums. Mostly mind the possums."],
  [KIT, "I heard your pumps keep failing."],
  [ROOK, "Failing? They're starved. Same as the rest of us. Lamps go dim down here every night, right when Uptown lights up like a birthday cake."],
  [ROOK, "And every night, Lightworks trucks roll down the yard lane with cable drums. Big black cable, thick as your arm. Down the manholes it goes."],
  [ROOK, "Nobody asks. West Town doesn't get asked anything. But you could follow that cable, if you've got the nerve for the Runnels."],
];

export const HOLLIS_TALK: Line[] = [
  [HOLLIS, "Careful there, the blades come round low. Hollis Penn. I keep the mills."],
  [KIT, "Someone said they turn backwards at night."],
  [HOLLIS, "They do, and it's no joke to a miller. No wind, no storm. The ground just hums, and the iron in the gears gets pulled east to west, toward the old vaults."],
  [HOLLIS, "My grandad said there's a lodestone heart under the Rise. Keeps the soil gold and the old guardians asleep, as long as nobody bothers it."],
  [HOLLIS, "Somebody's bothering it. I'd stake the mills on that."],
];

export const VANE_FIRST: Line[] = [
  [VANE, "A salvager, in my gardens. How rustic. Ottoline Vane. You'll have heard of my Lightworks."],
  [KIT, "Hard not to. Your lamps are the only ones in town that never go dim."],
  [VANE, "Clean, steady light, for the people who make the Rise worth living in. West Town has its candles. They seem content."],
  [VANE, "I'll make you an offer, digger. There are vermin in the Runnels, feral drain drones. They chew my maintenance lines."],
  [VANE, "Clear them out and keep your eyes off things that don't concern you, and I'll pay well. Better than any salvage."],
  [KIT, "Maintenance lines. Right. I'll think about it."],
];

export const WITNESSES_DONE: Line[] = [
  [KIT, "Cables down the manholes, a hum pulling toward the vaults, and the one woman with lights to spare paying me to look away."],
  [KIT, "The downtown manhole is open. Time to follow the cable."],
];

export const GRATES_OPENED: Line[] = [
  [KIT, "There it is. Black Lightworks cable, clamped along the cistern wall, running down through the grates."],
  [KIT, "It goes deeper than the Runnels. All the way into the Undervault."],
];

export const RELIQUARY_FOUND: Line[] = [
  [KIT, "So this is where the cable ends. A reliquary, and a heart inside it: a Lodestar Core, still glowing."],
  [KIT, "They've bolted a siphon clamp right onto it. Every cable in the Runnels drinks from this."],
  [KIT, "...Sorry, Ms Vane. Lights out."],
  ['', 'You pull the Lodestar Core free. Far above, every lamp in Uptown flickers and goes dark.'],
];

export const WREN_PROOF: Line[] = [
  [WREN, "Kit! Half an hour ago all of Uptown went black. They're running around up there with candles! Was that you?"],
  [KIT, "Vane's cables run through the Runnels into the Undervault. She had a siphon on a Lodestar Core. This core."],
  [WREN, "That's the story. That's the whole story! Clamped to the heart of the Rise, draining West Town to keep the Uptown chandeliers lit..."],
  [WREN, "Give me an hour. Every door in Saffron Rise gets a Crier tonight, Uptown first."],
  [WREN, "And Kit, go and see Vane before she hears it from someone else. Watch her face. I want a quote."],
];

export const VANE_CONFRONT: Line[] = [
  [VANE, "You. Do you have any idea what you've done? Uptown is dark. My guests are dining by candlelight like peasants."],
  [KIT, "Your guests were dining on West Town's water and East Town's mills. And the guardians in the ruins were starving to death so you could keep the chandeliers on."],
  [VANE, "That heart was asleep under a hill doing nothing. I put it to work. That is what progress looks like, digger."],
  [KIT, "It wasn't doing nothing. It was holding the whole Rise together. The Crier's printing every word of it tonight."],
  [VANE, "...The Crier. That girl and her little press."],
  [VANE, "Fine. The Exchange council will posture and my cables will come out of the Runnels. But you don't understand what's down there, salvager."],
  [VANE, "There is more than one heart under this city. And I am very patient. Enjoy your little flight."],
];

export const BEX_END: Line[] = [
  [BEX, "Kit! The whole town's talking. Wren's paper is stuck to every wall from here to Uptown."],
  [KIT, "Vane's pulling her cables. The pumps in West Town were running again before I even got down the hill."],
  [BEX, "And look at this. Now nothing's drinking from the Rise, the Graven core is filling back up all by itself. The heart's breathing again."],
  [BEX, "One more night and the Marigold flies. Where to after that?"],
  [KIT, "Vane said there's more than one heart under this city. I think we should find them before she does."],
  [BEX, "Of course you do. Fine. But you're buying the next engine."],
];

export const CREDITS = [
  'LODESTAR SALVAGE',
  '',
  'Directed by Matthew Dauphinais',
  'Story, code, models, music and sound made with Claude',
  '',
  'Kit Marrow  \u00b7  Bex Tansy  \u00b7  Wren Calloway',
  'Auntie Rook  \u00b7  Hollis Penn  \u00b7  Dobbin Wick  \u00b7  Ottoline Vane',
  '',
  'Saffron Rise will remember.',
];

/** What story people say once their part of the story is done or not yet begun. */
export const IDLE = {
  bex: {
    early: ["The port engine's a goner without a new core. Try the market up the path.", "And bring back anything shiny. I'm not fussy."],
    ruin: ["A Graven core, eh? Behind the sealed ruin door west of the market gate. Wake the crystal with a few arc shots."],
    asking: ["Wren's in the downtown square. If anyone knows what's going on in this town, it's the one who prints the news."],
    after: ["Still patching. Go explore. Just don't get dropped out of the sky twice in one week."],
  },
  wren: {
    before: ["Wren Calloway, Rise Crier. Busy busy, sorry! Unless you've got a story for me?"],
    asking: ["Auntie Rook in the West Town salvage yard, Hollis at the East Town mills, and Ottoline Vane at the Uptown observatory. Go!"],
    digging: ["Rook's cable goes down the manholes, right? Then that's where the story is. Downtown's manhole is open."],
    printing: ["The presses are running! Go see Vane before someone else tells her."],
    after: ["Circulation's up four hundred percent. That's four hundred people. It's a small town."],
  },
  rook: {
    before: ["Mind the possums, stranger. They bite, and they're not sorry about it."],
    after: ["Pumps are running and the lamps stay lit. Never thought I'd see the day. The cats are suspicious of it."],
  },
  hollis: {
    before: ["Hollis Penn, miller. The blades come round low, so mind your head."],
    after: ["Mills turned the right way all night. I slept like a stone. Thank you, digger."],
  },
  vane: {
    before: ["This is the Uptown observatory. Private gardens. Do run along."],
    middle: ["Clear the Runnels of vermin and you'll be paid. Otherwise you're blocking my view."],
    after: ["Yes, yes, the cables are coming out. Do you need it in writing? Wren will provide."],
  },
};
