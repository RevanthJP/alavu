// English: the field names, numbers and commands Tamil Nadu tailors say in English, including the misspellings
// speech engines really returned for them (each noted where it was seen).
import { LanguagePack } from "./types";

export const en: LanguagePack = {
  code: "en",
  name: "English",
  numbers: {
    exact: {
      zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
      ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
      seventeen: 17, eighteen: 18, nineteen: 19,
      twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
    },
    hundred: ["hundred"],
    thousand: ["thousand"],
    point: ["point"],
    misheard: { then: "ten" }, // Sarvam, Tanglish diagnosis 2026-12-05
    fractions: [
      [["and", "a", "half"], 0.5],
      [["and", "half"], 0.5],
      [["and", "a", "quarter"], 0.25],
      [["and", "quarter"], 0.25],
      [["and", "three", "quarter"], 0.75],
      [["and", "three", "quarters"], 0.75],
      [["three", "quarter"], 0.75],
      [["three", "quarters"], 0.75],
      [["half"], 0.5],
      [["quarter"], 0.25],
    ],
  },
  fields: {
    length: ["blouse length", "full length", "length", "height"],
    chest: ["chest round", "chest", "bust"],
    waist: ["waist round", "waist", "waste", "west"], // waste: Sarvam, testing; west: Sarvam, Tanglish diagnosis 2026-12-05
    shoulder: ["shoulder"],
    sleeveLength: ["sleeve length", "sleeve", "sleeves", "cleve", "cleave"], // cleve, cleave: Sarvam, voice test
    sleeveRound: ["sleeve round", "arm round", "sleeve width", "bicep"],
    armhole: ["armhole", "arm hole"],
    frontNeck: ["front neck depth", "front neck", "front depth", "front"],
    backNeck: ["back neck depth", "back neck", "back depth", "back"],
  },
  money: { advance: ["advance", "adv", "paid"], total: ["total", "rate", "amount", "price", "charge"] },
  neckStyles: ["boat", "round", "v", "square", "high", "collar", "sweetheart", "u", "deep", "halter", "keyhole"],
  neckAlone: ["boat", "sweetheart", "halter", "keyhole"],
  sleeveStyles: {
    "three-quarter": ["three quarter sleeve", "3/4 sleeve"],
    elbow: ["elbow"],
    sleeveless: ["sleeveless"],
    puff: ["puff"],
    cap: ["cap sleeve"],
    short: ["short sleeve"],
    full: ["full sleeve", "long sleeve"],
  },
  fabrics: Object.fromEntries(
    ["cotton", "silk", "polyester", "georgette", "chiffon", "linen", "synthetic", "net", "velvet", "crepe", "rayon", "organza", "khadi", "satin"].map((f) => [f, [f]]),
  ),
  fitModifiers: { slightly: ["slightly", "little", "lightly"], very: ["very", "too"] },
  fits: { loose: ["loose", "lose", "lūz"], tight: ["tight", "tite", "fitting"], regular: ["regular fit", "normal fit", "perfect fit", "regular"] },
  garments: {
    blouse: ["blouse"], kurti: ["kurti", "kurta"], salwar: ["salwar"], lehenga: ["lehenga"], frock: ["frock"], nighty: ["nighty"], shirt: ["shirt"],
    churidar: ["chudi", "churidar", "chudidhar", "chudithar"], pavadai: ["skirt"], pant: ["pant", "pants"],
  },
  commands: {
    correction: ["no", "wait", "change", "sorry"],
    save: ["done", "save", "finish", "over", "that's all", "thats all"],
    yes: ["correct", "yes", "yeah"],
    skip: ["skip", "leave it", "blank"],
    same: ["old measurement", "same"],
    undo: ["undo"],
    cancel: ["cancel"],
  },
  delivery: ["delivery", "deliver", "trial date"],
  note: ["note", "notes"],
  alternative: ["or"],
  fillers: ["inch", "inches", "um", "umm", "uh", "ok", "okay", "and", "is", "the", "then", "next", "rs", "rupees", "rupee", "measurement", "madam", "sir"],
  dates: {
    weekdays: {
      sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
      thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
    },
    today: ["today"],
    tomorrow: ["tomorrow"],
    dayAfter: [],
    dayAfterPhrase: ["day", "after", "tomorrow"],
    next: ["next", "this"],
    nextStartsDate: ["next"],
    days: ["days", "day"],
    dateWord: ["date"],
    one: ["one"],
    week: ["week"],
  },
  home: {
    newOrder: ["new"],
    newCustomer: ["new"],
    ready: ["ready"],
    delivered: ["delivered"],
    recall: ["measurement", "measurements", "size"],
    deliveriesPrefix: ["deliver"],
    notNames: ["order", "ready", "delivered", "new", "customer", "name", "today", "trial", "after"],
  },
  keyterms: ["chest", "waist", "shoulder", "sleeve", "armhole", "blouse", "advance", "total", "delivery"],
};
