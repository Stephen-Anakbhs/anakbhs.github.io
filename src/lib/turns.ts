// Handing a frame of a film to its canvas costs next to nothing where a graphics chip does the work. Without one the page
// itself copies every frame, and the three films of the projects took a slow computer from 30 frames a second to 12. There
// the films on the screen play one after the other, a whole round each, while the others show their posters.

// In ms for one frame. A graphics chip takes 0.1 to 0.7 of them, the quickest desktop processor without one 5.
const DEAR = 4, CHEAP = 2;

type Place = {
  /** Whether any of it can be seen now. */
  seen: () => boolean;
  /** Whether at least half of it can be seen, and it can be played at all. */
  able: () => boolean;
  /** Whether it would begin at once. */
  ready: () => boolean;
  /** For how many ms the others wait for its next picture. */
  patience: () => number;
  /** Its turn may have come or gone. */
  look: () => void;
};

const places: Place[] = []; // all films of the page
let samples: { place: Place; ms: number }[] = []; // the last frames drawn
let usual = 0; // what a frame costs by turns
let byTurns = false;
let times = 0; // how often it has come to that
let playing: Place | undefined; // whose turn it is
let timer = 0;

const lookAll = () => { for (const place of [...places]) place.look(); };

/** A film that is still arriving, or stuck, keeps the others waiting only so long. */
function wait() {
  window.clearTimeout(timer);
  if (byTurns && playing) timer = window.setTimeout(next, playing.patience());
}

/** On to the next film of the page that can play, one that has arrived if there is any. */
function next() {
  const from = playing ? places.indexOf(playing) + 1 : 0;
  const able = [...places.slice(from), ...places.slice(0, from)].filter((place) => place.able());
  const one = able.find((place) => place.ready()) ?? able[0];
  const changed = one !== playing;
  playing = one;
  wait();
  if (changed) lookAll();
}

/** All of them may play again. */
function together() {
  byTurns = false;
  playing = undefined;
  samples = [];
  window.clearTimeout(timer);
}

/** A film's place among the others. */
export function inTurn(place: Place) {
  places.push(place);
  return {
    /** Whether it may play now. */
    mine: () => !byTurns || playing === place,
    /** To be called when what can be seen has changed. */
    check() { if (byTurns && !playing?.able()) next(); },
    /** It has drawn a frame, which took so many ms. The last thing to do with a frame: it may cost the film its turn. */
    spent(ms: number) {
      if (byTurns) wait();
      if (samples.push({ place, ms }) < 12) return;
      const films = new Set(samples.map((one) => one.place));
      const cost = samples.map((one) => one.ms).sort((a, b) => a - b)[2]; // the third quickest: a busy moment makes single frames slow
      samples = [];
      if ([...films].some((one) => !one.seen())) return; // a sheet has just opened, and its film is larger than those of the cards
      if (byTurns) { usual = cost; return; }
      if (films.size < 2 || cost <= DEAR) return;
      byTurns = true;
      times += 1;
      usual = cost;
      playing = places.find((one) => films.has(one) && one.able()); // it goes on: the others may still be arriving
      wait();
      lookAll();
    },
    /** It begins again from the start. */
    round() {
      if (!byTurns) return;
      if (usual >= CHEAP || times > 1) { next(); return; }
      together(); // the page was only busy for a while
      lookAll();
    },
    leave() {
      places.splice(places.indexOf(place), 1);
      samples = [];
      if (!places.length) { together(); times = 0; }
      else if (playing === place) { playing = undefined; next(); }
    },
  };
}
