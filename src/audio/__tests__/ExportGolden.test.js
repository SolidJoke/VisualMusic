import { describe, it, expect } from "vitest";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { Midi } from "@tonejs/midi";
import { exportDrums, exportChords, exportBass } from "../MidiExporter";
import { midiFilesToText, caseFileName } from "./goldenText";
import { BRICKS, GOLDEN_BPM, THEMES, SPECIAL_CASES, studioState } from "./goldenCases";

/**
 * T1 golden — the MIDI export, byte for byte (VMU-137, entry of VMU-116).
 *
 * T1 rewires MidiExporter.js to read "what plays on this step" from the one
 * pure function playback also reads (src/audio/dispatch.js), instead of
 * recomputing each measure's chord on its own. That move must change nothing
 * a user can download. These are the SHA-256 fingerprints of the three files
 * SequencerPanel.jsx exports (drums, chords, bass), for every style in both
 * themes plus the brief's particular cases, **frozen from `main` at d277303,
 * before the move**. A refactor that alters one byte of one file fails here.
 *
 * Each file is exported with the arguments SequencerPanel.jsx passes (the
 * genre-name argument is ignored by the exporter; a constant is passed), at a
 * fixed tempo so a fingerprint does not depend on a style's bpm.
 *
 * If a fingerprint here ever has to change, that is a behaviour change of the
 * export, not a refactor: it needs its own ticket and its own review, and the
 * old value belongs in that commit's message.
 */

function sha256(arrayLike) {
  return createHash("sha256").update(Buffer.from(arrayLike)).digest("hex");
}

/** The three files SequencerPanel.jsx would export for this state, fingerprinted. */
function fingerprints(state, options) {
  return {
    drums: sha256(exportDrums(state.drums, GOLDEN_BPM, "Genre", options)),
    chords: sha256(
      exportChords(state.brick, state.progression, state.rhythm, state.octaveOffset, GOLDEN_BPM, "Genre", options),
    ),
    bass: sha256(exportBass(state.melody, state.brick, state.progression, GOLDEN_BPM, options)),
  };
}

/** Every case: every style x themes A and B, then the particular cases. */
function allCases() {
  const cases = [];
  BRICKS.forEach((brick, index) => {
    THEMES.forEach((theme) => {
      cases.push([`${index}:${theme} ${brick.name.en}`, () => studioState(index, theme)]);
    });
  });
  Object.entries(SPECIAL_CASES).forEach(([name, build]) => cases.push([name, build]));
  return cases;
}

// Frozen from main at d277303 (before T1). [drums, chords, bass].
// VMU-277 added the cases of styles 27-31 to both tables; no earlier value moved.
// VMU-217 (export for Ableton Live) moved the drum fingerprint — and only it —
// of the 13 style/theme cases with a Rim or a Crash row (Rim 38 -> 37,
// Crash 42 -> 49): 7:B, 8:A, 8:B, 13:B, 15:B, 16:A, 17:A, 17:B, 19:B, 20:B,
// 21:A, 21:B, 25:B. Every other case, and every chord and bass fingerprint,
// kept its frozen value.
// VMU-226 (styles, lot 1) changed the data of nine styles (1, 2, 3, 4, 12, 13, 18, 19, 20),
// not the export code. These 16 cases moved, in the files named after each; every other
// fingerprint (the 18 other styles in both themes, and the four particular cases, which
// are built on style 0) kept its frozen value:
//   12:A Groovy Funk: drums, chords, bass
//   12:B Groovy Funk: chords
//   13:A 60s Rock: drums, bass
//   18:A Modern Pop (Ballad): drums, chords, bass
//   18:B Modern Pop (Ballad): chords, bass
//   19:A Disco Funk: drums, chords, bass
//   19:B Disco Funk: drums, chords
//   1:A Rock / Blues (Basic): drums, chords
//   1:B Rock / Blues (Basic): drums, chords
//   20:A Classic Rock: drums, bass
//   2:A Doo-Wop Ballad (50s): drums, chords
//   2:B Doo-Wop Ballad (50s): drums, chords
//   3:A Funk/Disco Loop: drums, bass
//   3:B Funk/Disco Loop: drums, bass
//   4:A Jazz Turnaround (ii-V-I): drums, chords
//   4:B Jazz Turnaround (ii-V-I): drums, chords
// Why each moved is in the commit message and the pull request of VMU-226 lot 1.
// VMU-248 (bass leading tone per style): the bass file of three cases moved, and nothing else.
// Styles 5 and 6 are electronic and now carry leadingTone:false, so their bass no longer leads
// into the next chord on step 15. Drums and chords are unchanged in every case.
//   5:A Euphoric Techno: bass, without the header (was 3f7ad9fd, now 8cab2068)
//   6:A Nostalgic Psytrance: bass, without the header (was a30342c6, now 863c064a)
//   6:B Nostalgic Psytrance: bass, without the header (was 82d2f695, now e4e5be30)
// VMU-249 (Hypnotic Techno 5 and Nostalgic Psytrance 6 rewritten, data only): the three files of
// 5:A, 5:B, 6:A and 6:B moved in both tables (drums, chords and bass: new key, progression, drum rows,
// bass pattern for 5; new key, progression and drum rows for 6, whose bass pattern is unchanged but
// whose pitches follow the new key). 5:A and 5:B are renamed (was "Euphoric Techno"). Nothing else
// moved. The old values are in the commit message.
// VMU-275 (styles that sounded wrong, data only) moved, in both tables, one commit per style:
//   15:A, 15:B House: drums (Clap and Open Hat instead of Snare and Hat).
//   19:A, 19:B Disco Funk: drums (an Open Hat off the beat; A keeps the closed hat on the beats).
//   21:A, 21:B Bossa Nova: drums (the kick follows the surdo).
//   22:A, 22:B Jazz Standard: drums (a jazz kit: ride, pedal hat, light kick).
//   4:A, 4:B, 22:A, 22:B: the key signature, D dorian -> D major, in the files with a header only.
//   4:A, 4:B, 8:B, 12:B, 21:A, 21:B, 22:A, 26:B: bass (the third follows the chord, "deg:3").
const GOLDEN_WITHOUT_HEADER = {
  "0:A Modern Pop (4 Chords)": [
    "94a82ddbdc46fbd849a83bce8808d83da9eed42f14d3dd79b4603cc6c5d963b2",
    "9549754b781fb6fc49f369c7de22d512febbc49ce118cffa07c3d96852566aaa",
    "4e6ea3749ee4802f4ac2dbd0c89e560571a7ac60b27b299a4d527b0e76ef683d",
  ],
  "0:B Modern Pop (4 Chords)": [
    "94a82ddbdc46fbd849a83bce8808d83da9eed42f14d3dd79b4603cc6c5d963b2",
    "9549754b781fb6fc49f369c7de22d512febbc49ce118cffa07c3d96852566aaa",
    "4e6ea3749ee4802f4ac2dbd0c89e560571a7ac60b27b299a4d527b0e76ef683d",
  ],
  "1:A Rock / Blues (Basic)": [
    "a48aa2bee6cda9748b28b81fc21bbeec0bc3cb9609f7f2cccfa00f80219759a1",
    "ea754d9b6e1b05e12d49dd3aee5a205dcd553fa937e782cf7ed49860989e4b08",
    "8422e2dcc438b9534d42104a58dbcc568407f04027ae2450a1ed00816aaa6aa6",
  ],
  "1:B Rock / Blues (Basic)": [
    "a48aa2bee6cda9748b28b81fc21bbeec0bc3cb9609f7f2cccfa00f80219759a1",
    "ea754d9b6e1b05e12d49dd3aee5a205dcd553fa937e782cf7ed49860989e4b08",
    "8422e2dcc438b9534d42104a58dbcc568407f04027ae2450a1ed00816aaa6aa6",
  ],
  "2:A Doo-Wop Ballad (50s)": [
    "e07b7b82685698e2af5d94621e7cdd30fa0bc41acf3c38769ac25466f1ab0619",
    "6189826fe07489ea8ca64555d436b2e3b45bc0c80c809c570dd0b63d776e25e7",
    "0300601cba7baef9c58a7414825e862db71c8151f23edea65fe30ca44f328332",
  ],
  "2:B Doo-Wop Ballad (50s)": [
    "e07b7b82685698e2af5d94621e7cdd30fa0bc41acf3c38769ac25466f1ab0619",
    "6189826fe07489ea8ca64555d436b2e3b45bc0c80c809c570dd0b63d776e25e7",
    "0300601cba7baef9c58a7414825e862db71c8151f23edea65fe30ca44f328332",
  ],
  "3:A Funk/Disco Loop": [
    "d8ca81245ef2821bdaf2174b29a147f2cb4bca2a6fded1c94c7635c3ce87fdef",
    "c8f0b858fbe0e485cf8ed8be15ae5f8d63e54b8d60025cc568cbb6ef74e08841",
    "f6e5eec4ff013cb804bfd8e337d49598104da022ce0f1a46697d0593d1ea3c62",
  ],
  "3:B Funk/Disco Loop": [
    "d8ca81245ef2821bdaf2174b29a147f2cb4bca2a6fded1c94c7635c3ce87fdef",
    "c8f0b858fbe0e485cf8ed8be15ae5f8d63e54b8d60025cc568cbb6ef74e08841",
    "f6e5eec4ff013cb804bfd8e337d49598104da022ce0f1a46697d0593d1ea3c62",
  ],
  "4:A Jazz Turnaround (ii-V-I)": [
    "e8084aa31dd0872f45ff99645a5ddae1090b7f9bf6391b08880328a8d92b76f0",
    "16b83f737dba4e54e8c467e48fceca93e1e45089e6e22e98233411ca714a27df",
    "6b3308f6ba7121c88551e2cd6965ab60f44e2dc4701353ecbf77c93527cce271",
  ],
  "4:B Jazz Turnaround (ii-V-I)": [
    "e8084aa31dd0872f45ff99645a5ddae1090b7f9bf6391b08880328a8d92b76f0",
    "16b83f737dba4e54e8c467e48fceca93e1e45089e6e22e98233411ca714a27df",
    "6b3308f6ba7121c88551e2cd6965ab60f44e2dc4701353ecbf77c93527cce271",
  ],
  "5:A Hypnotic Techno": [
    "6f3cb8f0f478e47b690d3225deae9e9e5ab90348bf652f14e90dfbcbf3a812e2",
    "ab0910e8f4c0eaed98ea2c32e963e69acb405ca711d9ec18554b6e681db47136",
    "6b6c2e5cf5d84f23e8e3a70f74731874542113269009b3b9cd1c820281b95eea",
  ],
  "5:B Hypnotic Techno": [
    "6917f55f381cb15bd1afbc3c25ba2a0a242c209f072942767966b48d671ad559",
    "41259dc9a7c6884158dd318f19896bf268cc4e824619ca4183330abd60a49950",
    "bb0c7f2ab4275b2d1fc37138b6fa27bf0fa74f71e29b6b41e6ad08c2c22aed81",
  ],
  "6:A Nostalgic Psytrance": [
    "9fab022703ffca0a6d33949e9fc3082e8c25a68251b2e52bdbd6ff00fd16b89c",
    "6b11a3abc71dec8e3e69ddccefa259a89264fe2eb9d65f9ef0c5539983ac4281",
    "bd830857dd4f0c3bab9d195c93c960da8aa07a7d5d19bc4361a9a17ca44c8727",
  ],
  "6:B Nostalgic Psytrance": [
    "fb0805b8e96d608a7669244b00a87bd5792f0c51badede4887734803052b39fe",
    "5593db2f5833da765ed881b8c14f4a7de81ff793ee5ae797022f01a16de17a2f",
    "2dcbc8647a9beefdee11d0f980d21e711c299f4913a48afe1f3f0e0d07b4dcb3",
  ],
  "7:A Epic Metal": [
    "8ca8c83643dc1616671000ece822ef4b0881a1d6bbc906b0ec83d60c6a591583",
    "6e6a7974d767e92b4468b3161e18bd904cf67756aaed8a8c9a9a2b54a24dae56",
    "ea70937f78d99a1ceb825dda6b38080fd0aef08ba92b50934377dc7501894cf9",
  ],
  "7:B Epic Metal": [
    "4cf7567da2d930dc0ca9a0738bf9c41ebcdac374f98f6829ae34a9b9ba9b3021",
    "ab3ae6906a7288cf9bad327db3a2e79cbb9d40bff721c0439a1221912838424f",
    "a865f14d9cb26ca17b2a1e3eb5ada3ce16e26891f9ba8fb7e6fd4091a260d074",
  ],
  "8:A Joyful Reggae": [
    "57df3d9b9be5b264f72103bb0635e89ebfcb5eb07d32d86a85c08651048e4588",
    "c5c97aec419a0d97fe778f45c1fe31d8711c9dcef403bf311f9c064ea67f2086",
    "cc862624fd9f8519b06bfc10506ea6cb1b199040a78070ab4c992355fccd8fc1",
  ],
  "8:B Joyful Reggae": [
    "2f3b0bc7bd81c9caa9589d6c31c3d14597ce774868bd71eed0e99df12ca205be",
    "00ee3cccb47b74ff12992f8496e014cd4c24139014ec00c56c46d3a56024c005",
    "5edb816d10d31b4ded2f0d9a2f7bfe61bf9207268fc1fe0dcbfffa850d14c9f2",
  ],
  "9:A Berlin School Ambient": [
    "9f280269c696ccefd2aa61882d1ac93f968bac76488efc122a84d409efedd261",
    "25e98abd858c6799a6fa59804b67aa2b0e81729878ea79a2dbe75fbcc3776649",
    "bb108b5c9258e278405691c30a3fe0c5c8ba43bad4ba22677af11ddabaa90558",
  ],
  "9:B Berlin School Ambient": [
    "41a888389ceefa9374a0a881ef08aa2eb7355049e200fa52dfec0efd9a0fee10",
    "4eac7876cbcf93170732058ecc532411f3b09e7b9f1270d2306f28f9e193bd64",
    "9743f17994f45bac77757ca0bb09d0d9a85eb348e81ce7dd2dac11f710324ca1",
  ],
  "10:A Oldschool Boom Bap": [
    "8d8ed1f44bbaf98a79f599c9f0f8351a6da21e15aaa3c67125d72187d6d823eb",
    "665dbed66107abf33e589b4c53760dd898a990a14bf98919ec85f9dc90a056b0",
    "c8ae0cc8d967d6f7e07db8d721517f1c622904c7657ba956196005354bdc9aef",
  ],
  "10:B Oldschool Boom Bap": [
    "8f20b528a09c8a74c737d939c8fecd3ee8828eea90f5642e303259e81c359011",
    "311d10c93319f7756ffc84bfa7ba3bef3d94acf5725448de7b6e1558b983e9b9",
    "7501063545bd1ad14c24a57a2abe6ed9a6973e9c537b46ac8d6d1f81dfdb9dad",
  ],
  "11:A Modern Trap": [
    "be88fd641cfe8c373c55298a9a0641ca6fbb0891e76983581e7806999ed88fac",
    "549d565a75d03478ddf89f9bef668de3ee70e9637a9b829a13dc753ab2ffffef",
    "52ebb05884448b9114a7dfa1851373639c143a85fdd23fad7218f19148900372",
  ],
  "11:B Modern Trap": [
    "f9e64bcb670e0febd5a033974263e79b81460f6482117f4fec97b21e499b8d74",
    "2ab8f3d2b7196eb2905db2c8784eb1c65397b82d015590341cbba625c3010d72",
    "b6a1717e9869d659c726ab46963e85061f845186d8be79ccee351acfa5c6acfb",
  ],
  "12:A Groovy Funk": [
    "75b920c30d5ea4f9ec3f79ff66e4b9a536ee66cc852daad2a541018cc2acaf0e",
    "4f3bf0bcd16b42781d5654de35952d063ba7013157c649614a242d3c74d7f434",
    "41f4273647870df0c692b063c5af94846e537827ab60f9a0468d681351e489b7",
  ],
  "12:B Groovy Funk": [
    "3509c91fcfa3d58810b53e73d8375fb67f4b1aaaa1dfde06003b568daf2b8820",
    "9d367b85ab25fb8d272293b183c3aae7dd791d6649519bb8df51a2dfd9bcdacc",
    "9d7802718a0686d985d7c94e0af1709445f7adc4a360e77532033b407d2c5f9a",
  ],
  "13:A 60s Rock": [
    "a034f94cef607eda095b9e9655aeb5f71f50fe802c1c0e4794290c14b70f9b46",
    "539ba2efd8017e209e7c386fdcb719f5cb1637e69a2ba07dfbabbcf38f3029d0",
    "ccca7f3c1c17f2cd99cb728af3e183f2daf9dbbc2e6d09cda7a8295e1f78620e",
  ],
  "13:B 60s Rock": [
    "cc582ebfed5acd5f78f3a5e63770f37da514827564ec134543afadfd1821fa6b",
    "73d101ddea6d9490a57a4296112f8f06a47746e411cd0050ba780e3d2b4f277c",
    "afe279d8362a3357eda2fca26748d481ff8ad03096b5b78896a5659bd88a1732",
  ],
  "14:A Progressive Rock": [
    "9715ec491354d589a6c78c2eda422afa05d032b6653deff1e35b382084808d47",
    "e07250b7fee0ceb7eda9737ecd11d1bec26b31336f6dc10cb7079d989db6424a",
    "e6703f7dfe711d2ce85d89afe2e634ca619eeb606a5b64800032fb5c359dc022",
  ],
  "14:B Progressive Rock": [
    "78e03828868185bbddcee7ebc8dbbcf9fd6644a8f8a9086a9b94ee43b141ad29",
    "0189e65cefb10bb721507b02696fda167a4e9a4c518bb1b54c6e91e5cec4b674",
    "7f677d95d6f6f7927b001fe4dc3eaba0abea61da1fc663de95158e58cffe7b0c",
  ],
  "15:A House": [
    "c4e3f3cccb5478477251f0347a77db2c9b0d2aa7a300ab1b78197b9470315fa2",
    "916242b8fd2122e6db911ed0d7bdb7247f097b58d8edf8d59527bacffababb79",
    "20dbb60b6e96f1c77112657cf055b783c32381242e4c31fb6c208cfb42997826",
  ],
  "15:B House": [
    "41ac5fe350bc97d136ac5635aa486b344bf56478b1a17ba00751898f7f5be1c7",
    "6a6fe0619131565ae300eb37fc003c2e86b3dca3af6660903a0e4bc46e2bd0b6",
    "412966bf955dfe1e79eaf46cd33510d4d2b63a6bc13242bb5696bd851907caf7",
  ],
  "16:A Groove Metal": [
    "c6f490059dcce6c37a6ac0c8bf0ef40869ca7973b47fa668784b8e98201f52e0",
    "835195a9bc41e4ad1830a966b4e94a829a1721538fe8a446d3a01b2900f2489e",
    "b83d4503f8a26dbd84355d92737802491754dc3c7425f7548b3ce564b33b691e",
  ],
  "16:B Groove Metal": [
    "dd0ecb0b0d35c37921aa22ba0355f4d11db9792bb23ca4cda94b21fe88acdac7",
    "2e413112ffa904a8b9ba6346237a72476e8654eab51809e8d3d5c011eb051948",
    "04d5f94cbe25d39471f3e15f9935c32a604cdc4facf71fcd52aa48f0c3bef1b1",
  ],
  "17:A Middle Eastern": [
    "15aefaecec1b3b4defdca79f32a8cd72c467648b879a8bfd983de95dbb302fa3",
    "7a2dcc4849a6fba37951007e53814d5edffaf69144e108e867798fdf0dd10beb",
    "4801b87e124c186293684d5ea7cda7a29977b25044ec2420c3609d77311e509f",
  ],
  "17:B Middle Eastern": [
    "f7aab82c8dde69ebbb629feaffe5d33a74d769087bb7031b1c29114528b3bbe9",
    "debb5af33767012fecc4f41eed5ead2aa00970c03e1e3c3c014a9150a14d377d",
    "df0999b3efcd7fbed82c944538b7c107eb680a3e46eca002c0bbe9335adca205",
  ],
  "18:A Modern Pop (Ballad)": [
    "9050fb35abfabb9f1f17862347c0a0be51a17a8d59de9b692a29bb48f8c2a272",
    "639c3c90450ba183579ddc53c46e5450f1b4ce66f50d00a427a759164c4a2530",
    "53ff13168b59a50a608011025f6427adfc62d58fb5371aecc5cd8ec251304aea",
  ],
  "18:B Modern Pop (Ballad)": [
    "230cc25494a95f93775e23270a687611f8bce952c46a6f26e5289b9e44164904",
    "9549754b781fb6fc49f369c7de22d512febbc49ce118cffa07c3d96852566aaa",
    "4e6ea3749ee4802f4ac2dbd0c89e560571a7ac60b27b299a4d527b0e76ef683d",
  ],
  "19:A Disco Funk": [
    "eca685879ee12fbd433ea5e67aaa07dbe5f6bbce00aa452770c08f496d7ba8ad",
    "9afb979ed690bef9ded29e9120dd4da41eeba844a10eb26d67bf505a5a0648ab",
    "f38cf4529656b08bdac93743c4a937471b6b47b51364a7e81b87ff4383da5834",
  ],
  "19:B Disco Funk": [
    "77f6bad7f4ee8c91f39a97de77a9118caae20a26415b714c8ff98644cf6ff7e1",
    "dd071f38d84d6f0822875f7db0b98075c6c2cb15c732d31c9cdaa3eab9abc7ae",
    "8e519d53932683ef90912134498b50a1c599ef29be91eae21de5942cd068ee0b",
  ],
  "20:A Classic Rock": [
    "fbab79aaa8a765ff65c18206c80dcb9aeeb10d5f019e880fa61ee503cd7bc8ac",
    "acf59413c96a837398ad7b24d51ab201c944871f287da82bdc96d325f6fff5cc",
    "131584d5176faf11ab3a4a14c16e4f0a026d493b855a0a6961a1752051f0d009",
  ],
  "20:B Classic Rock": [
    "cc582ebfed5acd5f78f3a5e63770f37da514827564ec134543afadfd1821fa6b",
    "73d101ddea6d9490a57a4296112f8f06a47746e411cd0050ba780e3d2b4f277c",
    "afe279d8362a3357eda2fca26748d481ff8ad03096b5b78896a5659bd88a1732",
  ],
  "21:A Bossa Nova": [
    "e6210ff7baf6f4d255a6971580cd2070500ca78031fab58f1b723949f6c9eaef",
    "a7de41f8ac77b4b9401ffc72dd01873df64a3e00baf00190c11d3d9fafaf69c0",
    "7446b4e37d86f70c0b9ed0da80a31d93463744ca753b84c4ca0301c7a466d03b",
  ],
  "21:B Bossa Nova": [
    "1f4ab13e7dc94a35ce127505597c8bf3a145d025cf635a428c88474e0faad373",
    "92c3843e8d0065416b39010cc45dc6f358b48a17d3aea817041a9584baffa523",
    "726742edc1158e461ba0f90f96127e3e05c6b7889d47bf1fb1c2dbb5f4962fce",
  ],
  "22:A Jazz Standard (Swing)": [
    "22a8fc522b45c599f88a20a82729c9978a9a8b3ae6d18e2570dda5b01e93c204",
    "63ee944c2eab5272ce13edb5798663ca901a0b36c6ba63299da8eb2e48e44b19",
    "db917110002193e6ff00ad37d08d402661b12d27adbf59cbda37ed620acec435",
  ],
  "22:B Jazz Standard (Swing)": [
    "14ee661d03323533fb0aaa5eb53d21bf433dbe814b4403d6d8b7f4559c735933",
    "9706ce0d7c4800fb177e6b98e6f58f4d2ae1d5b62ee20e1506f3967d9679aa8a",
    "5f9f3339600d888706f590609e26df2be1c1a46114ac0b89f88299bbb1c0aee9",
  ],
  "23:A Liquid Drum & Bass": [
    "f5f4a6e1fa73f56594dfe44d4db729f1aff1a36f5ae1c10f7436eca1f0c1370a",
    "14c109bce2c6904277349e7716d4ea27e13d70c4c5e525f6176d0dc0ed745588",
    "f83846894e7b0126cf8db49cb7aa3fe8599f1be87bdc991fb2abdae3f465386e",
  ],
  "23:B Liquid Drum & Bass": [
    "e9468d003cfb09d416027e79a94e1b28cfd075ec819aa303df675c8f35376fa4",
    "20b72826de41f95c1eca5c56d017d3b1915ccafbb313a53f4d1df4d983f0694d",
    "b5594534250ab0df110c377f0db5994f1a4eee9d09f6aa35ab9c415f488311fa",
  ],
  "24:A Jungle / Breakbeat": [
    "76cdb733711a9e086ac083e0841e744411899552dcf90f2ee956fe7181ee99a9",
    "281d12b86802ed0ed30bb0699d099b216d0d347af076ab5d7714c87e547fa163",
    "9bf3a4b57cce5163424c1a7a86bde4e0182ff484d20f99a059dc37426637fa62",
  ],
  "24:B Jungle / Breakbeat": [
    "63e0433d60216162c7c540b943a3843c78115efcad808be7b810286586fee05e",
    "9afd14c12c7603ac571dc8ddb8ad4fcaca31bd1b1e67d88bc08999713196239b",
    "c163dc58653341cf3e142d10cabb9683d8829625e5253e2389437294fd43d097",
  ],
  "25:A Afrobeat": [
    "c1bdcbc334ddfdb5d143b0407b6a8f67f57d052d4836114d38aa00f0985add04",
    "5887b9a1d5addbfa681df69983f67d557cad0c16823aea7dc726d9cc2eefdced",
    "8e9096068b4739aa20d8c59d11293030dca9d6d032a688266dbb3da41cc274fc",
  ],
  "25:B Afrobeat": [
    "d82382a862428264a603f0ecc6768c968c4dc2897f3c8b08bd3b4c195a419acd",
    "b8fe7076bab1880daa2dcd2027e500149899c364894524bf77d9a063313afe44",
    "2adaa81d54b2a0f34994b3547bf52c7823020950f76c6f96a3b8d4c91ec2a93b",
  ],
  "26:A R&B / Neo-Soul": [
    "548804acbf0e9431d775884581bcb56e9c425876f4eb5a78ba381b59a3b916e2",
    "b61aec46489e82f2c820982c7380c75afc0d4e26ae01c342e973daa8fd0eea52",
    "fd7d1ab3478713eb572c92f06939950f328fbcab341aa039c211455596640f0c",
  ],
  "26:B R&B / Neo-Soul": [
    "09080f4f47630518e77862e8dac2eafd172e0f548c1390929dad160163dececc",
    "1e513531a399810d6a020829fa791e20d73e3781927b529ab8b4cfa5e9fcef51",
    "8b8e86063428a67521eceb678a8f33cbec05e67b69917cf8540722f48a180427",
  ],
  "27:A Deep House": [
    "1caafb88aef6d0cc26d7aa3ab0f2995f0a289d03a1db75c2c841c572e1232710",
    "5a2c7edc4bdcb88e5319cef605461c7eb6d327e13d1c0623028a68414edb463d",
    "9064f83602d7190c35631a2bd731d7afa82c4e4dac9fa540f1d87de975c5bc55",
  ],
  "27:B Deep House": [
    "16ef4b51eba011774362192b5b2e7e11276da412cd0266148a619c413f86bde7",
    "e4cf5a72025384d465ae574807db658be4be98bca58583396c6da6f062387ceb",
    "92fb6f73dc31e84c66226249b0904603631e6f4c42256179dea1f56e66e4b9ee",
  ],
  "28:A Acid House": [
    "c4e3f3cccb5478477251f0347a77db2c9b0d2aa7a300ab1b78197b9470315fa2",
    "6f55a4703b89e634ec1f3b8a69d8e35be5ea3c0107aae482265b8ad23dd1476b",
    "16627059779979d83612a2a3244ae800570435194d24c8d5e0ee6523eaff14d8",
  ],
  "28:B Acid House": [
    "03e269ce07bb5793056c73bf5121fd9a2d13122ccaf220e5b8a6350c38e81784",
    "6f55a4703b89e634ec1f3b8a69d8e35be5ea3c0107aae482265b8ad23dd1476b",
    "ef6dfe9e483b0dac4f46afad6559d0cb8f2c8868ed0e2ecd2abc4003b071ae8a",
  ],
  "29:A Electro": [
    "fbc0965460c7c5a5669227d1a58c7da70cb7a6e6c29e12513ab0f178709e1dda",
    "c262e413f4044ef7eeff043699f2311ef53835e1f998910a6cec02ce3f2ce5e3",
    "1a791cb5fee113eab93728a9f8be835e1a08a2ff6f23892cf5a74d30ad9e998d",
  ],
  "29:B Electro": [
    "adeaba103401470e43f444cf38348c9fdfd4d0589d0842546eb742ccc4fd8aa0",
    "9fbfc032a53efad3eca040d4feba6f791f0ace75e1ff93a824af638023b026a4",
    "b34e918a65a365e177312db4709b11c153f0bf368842a1f841907d7914fd5783",
  ],
  "30:A UK Garage": [
    "1c3ea3de6c1f0aecce11bfdccc9bb1d24fbdfa22a7f0deac6f13c91ea480c232",
    "6dafccbfa2a5a0e68a58c168740e00ba8056462d7ffb2a44644959ff7172547c",
    "e0ff66067ac1af26a16d46aa995b37cd50b1d56178aa729d3f0369cfb867aae5",
  ],
  "30:B UK Garage": [
    "f9fe689586da76abacf26caf27de6a1e7095effbdea2ac5287e4aa08efe59bf6",
    "6668731be0323cbf0397d8e37b8fcfaf54c3dae5f5ae66b9d866b9147040cfa5",
    "0f99844a5aac0d6ececc11222006f2a7dc71d5c203211cf6223600fe8e61fb43",
  ],
  "31:A Reggaeton": [
    "9513b5734de2608b3b867510287180d3a49595a484fdc3d917d29d72f3fa1b20",
    "c7eceb0c3158fd99183be2a7bd859f1b7bdbfc79dbd31bc689818e9efac62426",
    "622259e72339b7b5ecb118f15c4eded7a14feaaecbf8f4d8849837098eda9e50",
  ],
  "31:B Reggaeton": [
    "7e3c91f90b361c3154c6f4d160db32169d1ad7d8d921dacb75eda01a43e2b82f",
    "5032923926b960dc044077dddeb3185800ec41f201d182acd2cfa7658fa1d979",
    "08ef15a338a55581754d66dae92804f28bf28818d414ddd59aa95b037a32a775",
  ],
  "rhythm-absolute-0-6-10": [
    "94a82ddbdc46fbd849a83bce8808d83da9eed42f14d3dd79b4603cc6c5d963b2",
    "dcbbca340164bffa64fde29e2b27c1943e1cd9acc1e52d0f0d1cc005ead2ad33",
    "4e6ea3749ee4802f4ac2dbd0c89e560571a7ac60b27b299a4d527b0e76ef683d",
  ],
  "octave-plus-1": [
    "94a82ddbdc46fbd849a83bce8808d83da9eed42f14d3dd79b4603cc6c5d963b2",
    "672c2bf6e2d9c2cd57acee9fb25c466a637049339f19ca77fbbe73d9afe0305a",
    "4e6ea3749ee4802f4ac2dbd0c89e560571a7ac60b27b299a4d527b0e76ef683d",
  ],
  "progression-jazz_251_maj": [
    "94a82ddbdc46fbd849a83bce8808d83da9eed42f14d3dd79b4603cc6c5d963b2",
    "7a8f3f83b26f905ce471cdbdc62885653eba65263ceec6ff52cc3c4f22f8bccd",
    "3d6f731f79c7dbf6d85661f6fc838ceec14d6efeae366f6643f70ea4a736589c",
  ],
  "progression-three-chords": [
    "94a82ddbdc46fbd849a83bce8808d83da9eed42f14d3dd79b4603cc6c5d963b2",
    "0a80874dab7e6739788b9295ff27cfc8cc1c373528bab7eb204db3fb59c45e0a",
    "ef62f1ad090353d5c1d7119e307d9ee0c801d5fe72a9c78cedf44e3551627bc7",
  ],
  "non-bass-melodic-track": [
    "94a82ddbdc46fbd849a83bce8808d83da9eed42f14d3dd79b4603cc6c5d963b2",
    "9549754b781fb6fc49f369c7de22d512febbc49ce118cffa07c3d96852566aaa",
    "4e6ea3749ee4802f4ac2dbd0c89e560571a7ac60b27b299a4d527b0e76ef683d",
  ],
};

// VMU-228 (export to Live in one gesture) put the 4/4 measure, the key signature and the
// clip's end-of-track in every file. The bytes of ALL 58 cases x 3 files moved - and only the
// header and the end of the track: ExportHeaderEquivalence.test.js proves, for each case, that
// the notes (pitch, tick, duration, force) are those of the table above, which is the file as
// it was before and which `{ header: false }` still writes, byte for byte.
// The clip's end then cut the one tail that rang past it (owner's decision, same ticket):
// the chord file of 8:A and 8:B Joyful Reggae - its last chord, 480 -> 240 ticks. Those
// two fingerprints are the only ones that moved for that reason.
// VMU-248 (bass leading tone per style): the bass file of three cases moved, and nothing else.
//   5:A Euphoric Techno: bass (was 981c4c60, now bb88b562)
//   6:A Nostalgic Psytrance: bass (was e56ce1a6, now fb80378b)
//   6:B Nostalgic Psytrance: bass (was dd4c4264, now bcdc7819)
// VMU-152 (three-chord Quick Starts): "progression-jazz_251_maj" reads the data, now ii V I I,
// so measure 4 is I instead of ii: chords and bass moved, drums did not. The literal
// "progression-three-chords" holds the values that case had before.
//   chords: was 21e166d9, now fd56b168 (without header: 0a80874d -> 7a8f3f83)
//   bass:   was fcf765c9, now fe7dd080 (without header: ef62f1ad -> 3d6f731f)
const GOLDEN = {
  "0:A Modern Pop (4 Chords)": [
    "b27068b0d6d9ddb019da52c2248b11d6b5a947b6931180fcc3fc391f71d4a2c0",
    "b066f2419931bd8a227cc3ee2bba57222f97c9d7c4dac8cd4b511168b639eb44",
    "aeff8b6e7d95a5e839f15e4a9e37f3afb8a5cfcf5bcb4feeb20b7a051b203393",
  ],
  "0:B Modern Pop (4 Chords)": [
    "b27068b0d6d9ddb019da52c2248b11d6b5a947b6931180fcc3fc391f71d4a2c0",
    "b066f2419931bd8a227cc3ee2bba57222f97c9d7c4dac8cd4b511168b639eb44",
    "aeff8b6e7d95a5e839f15e4a9e37f3afb8a5cfcf5bcb4feeb20b7a051b203393",
  ],
  "1:A Rock / Blues (Basic)": [
    "65f391d48f7ef07915b19d041b4adcc7fd69382ca6095d7975c1aeee1f477d9c",
    "fe04500163d817fbd6cd78fd8168d2ebdfa7a73ae0a583657f73be4fdeefd49c",
    "25f6e526f14390fac02c123e604dd5c86a52336a043c19d4f9e44bf31c8323c4",
  ],
  "1:B Rock / Blues (Basic)": [
    "65f391d48f7ef07915b19d041b4adcc7fd69382ca6095d7975c1aeee1f477d9c",
    "fe04500163d817fbd6cd78fd8168d2ebdfa7a73ae0a583657f73be4fdeefd49c",
    "25f6e526f14390fac02c123e604dd5c86a52336a043c19d4f9e44bf31c8323c4",
  ],
  "2:A Doo-Wop Ballad (50s)": [
    "a7592a5691b5985d978ca6983e8999b0f5a51030f5f1d1b249f768ba642ca02d",
    "7408c0ac88dc8860750cbf5e3a54a30339ff89b078c882c46b47bcaea6474098",
    "c3772ea27acdcf1894eeb6edb2100efb306f2fcb88a6e5703bbd8d471eaa52ba",
  ],
  "2:B Doo-Wop Ballad (50s)": [
    "a7592a5691b5985d978ca6983e8999b0f5a51030f5f1d1b249f768ba642ca02d",
    "7408c0ac88dc8860750cbf5e3a54a30339ff89b078c882c46b47bcaea6474098",
    "c3772ea27acdcf1894eeb6edb2100efb306f2fcb88a6e5703bbd8d471eaa52ba",
  ],
  "3:A Funk/Disco Loop": [
    "69b11313d7d4aa1d5d491b94833cf72c212da9cd42985ef75cbb450de80dc171",
    "d9585be24a1c642ad7f86226c106ec99694f5784c120b28a8ce0b65d9daa1ef8",
    "34065f10c86693dc6dd6fe4c43455ecb4f0080fceb9aef98c46cc5085cfe91a6",
  ],
  "3:B Funk/Disco Loop": [
    "69b11313d7d4aa1d5d491b94833cf72c212da9cd42985ef75cbb450de80dc171",
    "d9585be24a1c642ad7f86226c106ec99694f5784c120b28a8ce0b65d9daa1ef8",
    "34065f10c86693dc6dd6fe4c43455ecb4f0080fceb9aef98c46cc5085cfe91a6",
  ],
  "4:A Jazz Turnaround (ii-V-I)": [
    "4d8f43a2dcfb90f3836b00c8be586c30a2a3299d8c0572c88e55b868f6fdd9ba",
    "35802a9110cccc95affe29c34ef4a4fde9c202bd883e297c1b8df59b5f6f09b7",
    "4ba4942df54c6622e7ed5dbba94c8da8ef3d2b50bf332af7f55a0b25637d7107",
  ],
  "4:B Jazz Turnaround (ii-V-I)": [
    "4d8f43a2dcfb90f3836b00c8be586c30a2a3299d8c0572c88e55b868f6fdd9ba",
    "35802a9110cccc95affe29c34ef4a4fde9c202bd883e297c1b8df59b5f6f09b7",
    "4ba4942df54c6622e7ed5dbba94c8da8ef3d2b50bf332af7f55a0b25637d7107",
  ],
  "5:A Hypnotic Techno": [
    "209f00fc0330067223904488ef66faa992d7b8a3975e69e6bbf281a95995da58",
    "fd528639fc360747a1cfcfac9a004539ee05e7f385485987d4473db91eecac7d",
    "7c76e052ccd03ffac01350c57212609790919a9f4a9d598a946bcc6a365c4ec0",
  ],
  "5:B Hypnotic Techno": [
    "97d2dc71f27482a6f8bd065ebad2159ef0ae0779ba51cf8168b07a7814a4feec",
    "0af77128eec8856ce6c0dd00a3b2260333b08a7fd731f23c512c91c5ef57b6fa",
    "c9a6df836c50176143f22fb26f7496183a32b7dee046b81c0f19ad887045773e",
  ],
  "6:A Nostalgic Psytrance": [
    "e5b48dcbb4b171cac6ce81de3a56d1f5185180a7180974691179fd2a1df71109",
    "b0a184efddf4337e112732631ba09c1bdc7e1140d93403fcd005253a03790f90",
    "a9ed6810d3619091b90d64d5c7735924ba54617ae348f53565ecc452826ea066",
  ],
  "6:B Nostalgic Psytrance": [
    "122cd62e90b345bf91a9973bc40a7fe4d244dda2cf400b26ca3f5b33ec5f7454",
    "70c5cbe35a22dcb33e5ad016a7f92339d52b7fb92a346a84da61230f537fee50",
    "53e8bfd8166288322f0a13342ad4787e98bd2eb225984af6e7c50b7cfc40506c",
  ],
  "7:A Epic Metal": [
    "27c7e6689deeb6fd44d52e78c1740e4fe2578bab9aafe55c33b0f4f4ab149752",
    "625a77aba721fb0956f2425b594352696e3b6153b391425935dc61dccdfed7bd",
    "e4daef958446bb96a8c213c65f1f67dee209566aecf459364c37cceae137103a",
  ],
  "7:B Epic Metal": [
    "6b5e24318d43c743cd2040717fe9869794f553775fc977a77f20be8cedc396b5",
    "d786ba3c30c2be1a73a34060028c270c4e0c85a62a907a6fc7bcb8f549444e03",
    "ee9cb0efaec6aff455b50b7868c6e8feed84650ab336d05b511e0fb2c1c96b7a",
  ],
  "8:A Joyful Reggae": [
    "fb283eff76c6921d677814a1316bab35c41c397fffd362e32b255831e6990841",
    "0cfc72a3362ee35d0426f0b455bb79454334ede2a6986c254c1975e9e9d146e7",
    "e9b51ff3f38ccc9e5fcdf2a65e07a229745daeae2c788e2a6842df29a907e940",
  ],
  "8:B Joyful Reggae": [
    "64a30864c038bb5022dc02013606b2281323441286749c881e2346ed36803187",
    "f7cbef4fc274234ad4b461b0c0f26c177d645e6715c8e958c0d6a8b0255e170e",
    "8f09e57e776e450ab9c493ab9498087e8a18ba888ee5fa93c94bda5b7fac3dfd",
  ],
  "9:A Berlin School Ambient": [
    "f5e3e35aac29ceee08e8b2024ca624b3a9201865c4ea12e8002386ce595b99ed",
    "a716d33bdd889223badec33e21a0a89b74479d8bd2fc01f13e552378f3de43c5",
    "b46cd2c6285b6b198db74de71157d217bae6510c0ae0fd81e0e233ebf56d3255",
  ],
  "9:B Berlin School Ambient": [
    "603b8747256339912e670d4f3d134c348ce3a7a407d19f7a9514de3a0898b196",
    "dc445f9671edaa93f1201b1993c691b9935628b5bb2cedd1cd98d053b53768a5",
    "35b34de2e74c4ecdbe76dd3bb6bff2645a1f6a4077b5a3596e749b47fc24b7f8",
  ],
  "10:A Oldschool Boom Bap": [
    "c0a8384c077dbe07ca9afcc955762d7d07ec2267e20c9fd6fc4548e435c1a091",
    "ac7b780d2cb7f4bfd1cb09eaa7ff9298b6f09aeb35b3acbf479ebd300f778eab",
    "6006027a24739ec1a1abfc01a4dac9779590b9be1d7483280a64dd16229805d7",
  ],
  "10:B Oldschool Boom Bap": [
    "ef1dcf62e1aeb1c9bc4382bbf3ec6b88e5be63a509f969d849009ab033a1ae0a",
    "d6a0c214004e736172b279b7abcacfe2c055c85622e4fa1edee5b3a36aa087e4",
    "11985a68c12ea7dbe22e60b9b5858418872aa03418449d54baf187e35d813506",
  ],
  "11:A Modern Trap": [
    "b2a50ac1123de5c5abfec595452bb214707e90b8b68cdabc29e1681d1e239525",
    "0f27a5bf03afd22005d0897702db8929c2f8f05cd05b93c8c9d670c5c964efa7",
    "1a0781df5994d2c9a1bf50e8e85f8610bee53468496942ddf7df1e79fde53619",
  ],
  "11:B Modern Trap": [
    "7a80b82516c51dde4ba6598b8c7b8eb72eb87fbf5f177495edb273ef2332095b",
    "ae744ae9e427e1e31747faae289489fa98539936389d5e005253edcdf7ea3f44",
    "174ba95eea1d5527adbb00d7b55dac5d38f3f3402793f3794c180a1de0fe327a",
  ],
  "12:A Groovy Funk": [
    "cd0ed2570b8852512a3695f6066ca12353536552c770eec062cd1063e4c52208",
    "5ac818a6447a4475c4a198d4ab4ca3b45b5562d9275ec50cbf88b7d6ee1dece1",
    "2fcb430e90b113e468f83ff3b9069586af793c8b2d7993b3618154bbfbba109e",
  ],
  "12:B Groovy Funk": [
    "e62d27d10f1547c492e030b5bbc5081aca075850faabb5fe01cc8f55977dd237",
    "18f41608728883da340dd0e0795d4b8c2205d34e7d72ddf16f0de0802787a543",
    "5998e2e1e02e5c40c515bd4be4d672dd36cf538646d03ed5e2b4ad5819cd718f",
  ],
  "13:A 60s Rock": [
    "1c85fa1493bc177e680e3b81f94ff021a1bffec3ade93e8561b8189f4c8f8023",
    "ffa986f219cf3ead793fd448d37e96eb5795d30d149e073a2e50145d6a4d167a",
    "f67cbe2b512a16bdf385f991cf72ccde8168a432e747e5c725b4c0212198a4ac",
  ],
  "13:B 60s Rock": [
    "742096daee8096a91f8435264ae56dd7eca55c437a6b187837df7e19890416a2",
    "ed736eca125d43f1c3daf75eaf8adbda38cdac840484e2c984cc6822ad7a50ca",
    "5289486f0d82a2a61bdd3f67d82558d5acae8f422a8a5dc85d84e1c313d0c228",
  ],
  "14:A Progressive Rock": [
    "da9f355a5965d552e0d672c26a34dec17cce4e426cefbf113ac7cda7a3ed0b7e",
    "0a2e207e5e0e29d315b1aa4c5e6dfc21c1f1b9d9bb04b31b2feb3b8f72e9311f",
    "cf0022db9bceded839170e3398012dd95c82a11cc88c06867bb41f4ec29ba64b",
  ],
  "14:B Progressive Rock": [
    "8dfd9bde281239f913800f514c1ea485e50706f8992ff34d0569c988f3628701",
    "bab3bbfc14f33bcfdf2d9bc65b69c0152b0f2238772e8cb56db7fd0ffd81871c",
    "ca3917f041c5ba26dea58c1bbc09e79627d8406ac398ded218093271e1f6f7f3",
  ],
  "15:A House": [
    "8991a10a8d7b9bdb54ddf93ebee91aa4495f26ce97c5370961994073652dbda3",
    "b8254f1d5a1e2930af43b19bcbb830c96f14df2b196fdd70184d8b1b113b072f",
    "60d8a0f3d6e207b6f6f06c573071f5b677780534605684c532292d3900d8e25c",
  ],
  "15:B House": [
    "621d22a211ed2940d07cd0c6e5b12487f6f89d72024ca1dce4c04ed1638b78df",
    "ba30fdb930763cdeb106ae1a8289ca494a5d483b16154022a2a9a671a2254c25",
    "f561369291c9a7a0ed61f18e78dceb9f6490a5b721dbe88a929e9215cc57c75c",
  ],
  "16:A Groove Metal": [
    "59be1f046d81ef19a53f9857641bce3f1e9653f8801d1b181f6215f709a945a0",
    "71faa0e3ce0b785bd63659e07d161df913cb483b76b1618583e5bd579bf4e3a4",
    "fad5a9d87ba102f4a3ac6d22e9f0a1c95b9acbad0fb5d99fdd9270c04673080c",
  ],
  "16:B Groove Metal": [
    "08d850cfac7b4bcf7edb1b941c117d61beae7722a370cffb12165c31e9762b6e",
    "9fe0abf7b989f89ccf51860ea521b91df83f284e90b93d888cee0ccc66ecf509",
    "324e09899784f131054b8ea244217a3f0fb8fd1fe5ccdab0185dc9d38ad86be9",
  ],
  "17:A Middle Eastern": [
    "584007b3ac723696e854260ec46469376c436b15742bb0a090e26ac9e0923acd",
    "f4b7e93e3df20d01a66eb04e9206a938d4424965c8130d4c4b37de0fbe7dc4c9",
    "86eed38ee45754c81006d864fb7145cfa7ffde4cb3bfa5df43e200c866e13aa9",
  ],
  "17:B Middle Eastern": [
    "921c6b632f7d9716a71b64f496a5c1c501e9ce79c480579bce63cb827cbbd638",
    "478cbe5828080982ee73b0e6a050c37d4e84b9b3f8b70d95945977644463bb24",
    "86d3eef2fa1201f95399ace07b094ccf97c52554c5ce55c0dd72a04fcbfb2bad",
  ],
  "18:A Modern Pop (Ballad)": [
    "1e754e094ba1b5e1fabca72c919540e068b7d456e033c77182a9b18e3a8e00ee",
    "7c06dbb61e126401addb5ec60b3b81e906ffc3b126fc397919b82aad2f56537f",
    "798420783e862b42db7aa40b122012345a3facd40e6b721ab6f7c1315cb704c0",
  ],
  "18:B Modern Pop (Ballad)": [
    "0b4b28023dc0f2acf878a080356548a8fa26433e4da4e3d8f9d1d8aca8bdd8e6",
    "b066f2419931bd8a227cc3ee2bba57222f97c9d7c4dac8cd4b511168b639eb44",
    "aeff8b6e7d95a5e839f15e4a9e37f3afb8a5cfcf5bcb4feeb20b7a051b203393",
  ],
  "19:A Disco Funk": [
    "7f0e6d54e42c42f4efe720ff997eba7f7da6b662521691558ce58bcc7e2489e3",
    "44bf6faa6872d95724a0d69d55d4e67493f431c8af3c999f4905ad3a2ee5de2d",
    "65853326fc1bc4182fbe7c07d2f356f3eb29f3849de0b17a53a7b3952d8b1527",
  ],
  "19:B Disco Funk": [
    "42ad811219dd9ad426935e1fe6cb22c6be124dfe95cf2a70ffdce93121ab2f2b",
    "02ce47bdf5352ec8acc7f5776f4c76d14d354fed67eee911abc61163d1a71377",
    "6121da1a27132b117620b244f2991cf8a79bbc9d45a5e9baa0e90acedcde6b12",
  ],
  "20:A Classic Rock": [
    "1f60549ad8804c8b0d4687de78e12f60d292c4530e558cd12af9a4de2c80e169",
    "61a75d61f47294cfb91489b35ed1df734a72c32f7c5349d7f9e98efc758f7ab0",
    "f3e5945b7403b33135d1f5001bc9f82e08212c58481415da368f62f8601721a4",
  ],
  "20:B Classic Rock": [
    "742096daee8096a91f8435264ae56dd7eca55c437a6b187837df7e19890416a2",
    "ed736eca125d43f1c3daf75eaf8adbda38cdac840484e2c984cc6822ad7a50ca",
    "5289486f0d82a2a61bdd3f67d82558d5acae8f422a8a5dc85d84e1c313d0c228",
  ],
  "21:A Bossa Nova": [
    "f670712547fdb3c5034abf6c179d859c45a145be68c9b04e83705ad15062e64f",
    "03b7a6566c1583af6ffc8e3e04084c14a2b8f5eeaae8f4015b55d5a722f4c6e4",
    "3832f8f8a139a720891aaa28acf2225a8f2b7c51ad4a34f5c2a4aeae787edcaf",
  ],
  "21:B Bossa Nova": [
    "eabcc05808e611585d30d0fe81ad3d9b47b0debfbe6093c4689b7786e98d4543",
    "c19e21201c2abf9e7a14437ca14c0a8353266ce999e6e59277a7a6db20041ee1",
    "fdc42d7d42cf61e69d270f9902920e33537c5d74b26eabbae0e860d4275bad53",
  ],
  "22:A Jazz Standard (Swing)": [
    "711a0c6a012d8e5868674ebbdb6bad1f8aaf1f061bd1e52394c477a2cbaf10cf",
    "77845692da76c84caa88da9aea933409ce01191e3d2af7e07b4a39d140f8f5ea",
    "ed22db747afaa54a94b9d71e4b952be7acc6a0ea3a28127d9a9ac667c6e57713",
  ],
  "22:B Jazz Standard (Swing)": [
    "acc8b57e8b4129fa62f0b2039041151330a7b044a85f56d1cf7b1309ac91af90",
    "0bea99cb67c08921af27baa8ca0526e7c00d7ab852aef1e2254a80fe93dd4fb5",
    "ec9b899e450ac40631fe10d8b36f66b6c261d1528a31178983fe340c8b4e56db",
  ],
  "23:A Liquid Drum & Bass": [
    "59cec32b07275c71a22b4ec3b98d6e2b223129f0ddfe51dbc164c4148719322b",
    "694a79911e059b06384c6a29cf2787a8b9df21c7ff826c62cdee933cfe1bfe3c",
    "cc7d9c459114d1dbda54da7d8e1772675de1fb5c08c6aed2b9c21085fb5c5344",
  ],
  "23:B Liquid Drum & Bass": [
    "aa973d267d0d838fd78e85757128332024f8010361321589603b8c08fb46eb47",
    "b0edbaf630197c2be5170242c1b461c4b04e4e34513cb332b09c524024e7e327",
    "a69ab6dcc10957cf3a80200a665af00430c8c5dafebc69bf91c52a87f644c63e",
  ],
  "24:A Jungle / Breakbeat": [
    "1370ba1e767e88af1e87ee43d2252a618baed1a58fd6ac0a585510c78e9e76eb",
    "b9be7f21a4bc0b8a86ac643fe3d079b23d060466a54421af48e7ac9646865a48",
    "c6fea4602636582e0e3f94db2ae4bef160f2fd4535fbc3577be98ad4d6cb9a3c",
  ],
  "24:B Jungle / Breakbeat": [
    "c9de39a8368630bf43d903625eeed49b79b188cf7c231697867cee24843b1561",
    "6e29eb51f101102c0f1d8379c44f6212bf51c89d66a9905c98d3772819f2579d",
    "e1ea783a553e6ce0bc8856d1ef59325590deb7d1ee44d7f76e489c486cd43f4b",
  ],
  "25:A Afrobeat": [
    "c193560549bb8f121f8393259e82306bf46b0123891142853cad512cf589b0f5",
    "8a957480a73e6080eeefd6b461a12c6b24eab1ac3e78ddb7068bcb4eb9eec2f2",
    "a116ed47c54c5324a06699e855cfa78f3e07920c53c20c093b9d0c44a569ce03",
  ],
  "25:B Afrobeat": [
    "ff18beef4af3e4d16fb6457ade8dc67c527dc6b1933a9bca5df866a440438714",
    "3cf9ece6d42ed66efc89c6c606618906ef4681910a589514fbc36113d48fb974",
    "8c0da9f352fa8f262c1f06a01d72033b56983a3d66d4b830ec7b7bba76c549a6",
  ],
  "26:A R&B / Neo-Soul": [
    "45f0feebf4a0d90f7e607c6b5c605e3905e38abd297cf4e0eb5a42569869657e",
    "025819e016e9d47de39af35555ac0ec90509d48d6546a4a82927d2612a80f40f",
    "697b6a3801936e72fea13b4eaf9f916e0f6b1e601f6bdb6207dc8814da602bad",
  ],
  "26:B R&B / Neo-Soul": [
    "ab30ea44f838e18f09b01115e2dfc1a88bda6881f1a33080d593bb588a68e6a6",
    "be03d3fed76afb0faa6f13b93598847f5a4d830ff03b5f944783b9d58ca96b56",
    "3ff71910848bca6d086a1f13257852cbd52f866530921821d5d4ca198d3aac7a",
  ],
  "27:A Deep House": [
    "8adbdec65563966872e6826bf19ac26bb1f0c9ca316ab9a880edde8306721739",
    "a43f65dcbbdfd8a951bcb8ed6916bac88d5c780e8943fe7b6d9c9a7ae93a7c06",
    "8310e220025fea4414e71e68adb08fe65c203d6515adbc3d655e1274e3e51614",
  ],
  "27:B Deep House": [
    "baa3965d649d8b275ac8e0c650680ef02e906592f1ef56b67951af9c591236c5",
    "bfcd82c90f459106eb2957365ddc42ebc5f12c9bea590c0430a002a455fd9287",
    "615b4752e0af148b4341124e35d375027814a06604c8db478eeea8d7f98ed1c3",
  ],
  "28:A Acid House": [
    "8991a10a8d7b9bdb54ddf93ebee91aa4495f26ce97c5370961994073652dbda3",
    "c16c516b08a9e8adca7cd69b47eaa1f624b19b5613d72d1d19dee657b11a7427",
    "d768d5210c7293e4a763d7f30a0035e34c7c11c044e487ed68405e0a8f435e46",
  ],
  "28:B Acid House": [
    "0ef65509e369b22fc88aee786de415eb83985faadc214faf92c184f39c7b3bf6",
    "c16c516b08a9e8adca7cd69b47eaa1f624b19b5613d72d1d19dee657b11a7427",
    "9cb166606fd6640869bd6d97ad4ec058d752ce0a920cb9433e984f66578eef18",
  ],
  "29:A Electro": [
    "3af7fe75ed85630cb00b62f2428e79087a699c86a41605baf6459efbfc50c3d6",
    "3bd96c027261b50842f15f327dcce9f980b493ac9ddad8ad57def977489d04f1",
    "0299bc912e37d45f6f0ead4f7ba3f86480222f06a668b19601f8039b21238f0c",
  ],
  "29:B Electro": [
    "ec9ff58d474ecbb25de51e6e61e3b680bb481e1492e943d2a2e9462d8301538c",
    "73a05b2d45f549310cee76801c2a2542752e758f7b598c240a60b22ea555a56e",
    "d9f2b47b100d6c6d142060a74a5b0f3fb8c71e90c70f2b9a890940d2cb8a6692",
  ],
  "30:A UK Garage": [
    "9f19628b641c10a19e0ac3444b1b21403ed4ff20f54c5071aad2af84430455ae",
    "95f5055831455a5e1e49393b20a55aadb7050a1bee82e6132089442571dce7ab",
    "520055df93215df299e0710b3e0c9bd7b038f2dd9e7915c9a5f2e3df2ee153bb",
  ],
  "30:B UK Garage": [
    "ffdd0182ad5745cac9f58b854b528264aefb4d83b636919e3df11e036615fd37",
    "696984017c55aa0b9efd6ee6b97b54b398dee3b3f54e77e314ebf951f1e30eef",
    "b92ce40d7c1f2309b40cccb990cc62ee90fd16275dc0bbfdbbeb0361d7900f2a",
  ],
  "31:A Reggaeton": [
    "db9f4929fc2b6f157745564aa32e4c69029aa00e803261fee00b521b109908d4",
    "348f9df16a333786bd7b8964baa05abf71a57c681cecf1196843dafeeac2ce0d",
    "b6c8cde32307cb42c32f80cef8941dfbeba4543456837236ec246640525366d9",
  ],
  "31:B Reggaeton": [
    "0e22699aecf7d5d59d77ee959f9022548d095252055e63ff7b75058b7f1d325d",
    "35c55b2bbd9749cf4167f820a9bb82ed9420ef9e423ed2ca6d13d1fc2a8fc6e2",
    "ca0243eb53dd8c7879a331d7a009680121ba39ffbaaba6e1c9396c23079e605a",
  ],
  "rhythm-absolute-0-6-10": [
    "b27068b0d6d9ddb019da52c2248b11d6b5a947b6931180fcc3fc391f71d4a2c0",
    "1835974f5ba3c4b2a798f6ff60e50343ce9bc81bab05210a5f4da7aa3d5c76f6",
    "aeff8b6e7d95a5e839f15e4a9e37f3afb8a5cfcf5bcb4feeb20b7a051b203393",
  ],
  "octave-plus-1": [
    "b27068b0d6d9ddb019da52c2248b11d6b5a947b6931180fcc3fc391f71d4a2c0",
    "a064db11e8de9fa59e4a6209412628e74b6c2b3697a8aeb76480766032a0fa08",
    "aeff8b6e7d95a5e839f15e4a9e37f3afb8a5cfcf5bcb4feeb20b7a051b203393",
  ],
  "progression-jazz_251_maj": [
    "b27068b0d6d9ddb019da52c2248b11d6b5a947b6931180fcc3fc391f71d4a2c0",
    "fd56b168b01f0fc2f671a98aaedac0d263c3a0ce1dc1003fe3f710b979e807e3",
    "fe7dd0805fd4370271bcab206cb6a61b95430730d73da0891cdbd8aa73772a14",
  ],
  "progression-three-chords": [
    "b27068b0d6d9ddb019da52c2248b11d6b5a947b6931180fcc3fc391f71d4a2c0",
    "21e166d96f061e057ae3bab2ea49e0301f632fa5055500649ff9f78f7face32d",
    "fcf765c95b750f6ecc65f3290b5d4076db7fbe02983688baf8be4e010f39e536",
  ],
  "non-bass-melodic-track": [
    "b27068b0d6d9ddb019da52c2248b11d6b5a947b6931180fcc3fc391f71d4a2c0",
    "b066f2419931bd8a227cc3ee2bba57222f97c9d7c4dac8cd4b511168b639eb44",
    "aeff8b6e7d95a5e839f15e4a9e37f3afb8a5cfcf5bcb4feeb20b7a051b203393",
  ],
};

describe("MIDI export golden — T1 changes no exported byte", () => {
  it("covers every style in both themes, plus the particular cases", () => {
    expect(BRICKS).toHaveLength(32);
    expect(allCases()).toHaveLength(32 * 2 + Object.keys(SPECIAL_CASES).length);
    expect(Object.keys(GOLDEN).sort()).toEqual(allCases().map(([name]) => name).sort());
    expect(Object.keys(GOLDEN_WITHOUT_HEADER).sort()).toEqual(allCases().map(([name]) => name).sort());
  });

  // Positive control: a fingerprint of an empty file would also be "stable".
  it("fingerprints files that actually hold notes (default style)", () => {
    const state = studioState(0, "A");
    const count = (bytes) => new Midi(bytes).tracks.reduce((n, t) => n + t.notes.length, 0);
    expect(count(exportDrums(state.drums, GOLDEN_BPM, "Genre"))).toBeGreaterThan(0);
    expect(
      count(exportChords(state.brick, state.progression, state.rhythm, state.octaveOffset, GOLDEN_BPM, "Genre")),
    ).toBeGreaterThan(0);
    expect(count(exportBass(state.melody, state.brick, state.progression, GOLDEN_BPM))).toBeGreaterThan(0);
  });

  it.each(allCases())("%s, as written now (4/4, key, exact length)", (name, build) => {
    const { drums, chords, bass } = fingerprints(build());
    expect([drums, chords, bass]).toEqual(GOLDEN[name]);
  });

  // VMU-247: the same three files as text, one snapshot per case. The hash
  // above is the lock; this says which notes moved when it does. `vitest -u`
  // rewrites the text.
  it.each(allCases())("%s, readable events", async (name, build) => {
    const state = build();
    const text = midiFilesToText({
      drums: new Midi(exportDrums(state.drums, GOLDEN_BPM, "Genre")),
      chords: new Midi(
        exportChords(state.brick, state.progression, state.rhythm, state.octaveOffset, GOLDEN_BPM, "Genre"),
      ),
      bass: new Midi(exportBass(state.melody, state.brick, state.progression, GOLDEN_BPM)),
    });
    await expect(text).toMatchFileSnapshot(`./golden-events/export/${caseFileName(name)}`);
  });

  // The file as it was before VMU-228: not one byte moved.
  it.each(allCases())("%s, without the header: the frozen file", (name, build) => {
    const { drums, chords, bass } = fingerprints(build(), { header: false });
    expect([drums, chords, bass]).toEqual(GOLDEN_WITHOUT_HEADER[name]);
  });
});
