export type ExamplePage = {
  text: string;
  image: string;
  type: "story" | "action" | "front-matter" | "end";
  caption?: string;
  frontMatterKind?: "title" | "dedication" | "belongs";
  scene: string;
};

export type ExampleBook = {
  slug: string;
  title: string;
  about: string;
  occasion: string;
  theme: string;
  style: string;
  age: string;
  pageCount: number;
  summary: string;
  featured: boolean;
  occasions: string[];
  recipientName: string;
  subject: string;
  bookLength: string;
  dedication: string;
  placeholderArt: boolean;
  pages: ExamplePage[];
};

function art(slug: string, index: number): string {
  const ext = slug === "dads-sky-day" ? "jpg" : "svg";
  return `/examples/${slug}/page-${String(index).padStart(2, "0")}.${ext}`;
}

function book(input: Omit<ExampleBook, "pageCount" | "placeholderArt" | "pages"> & { beats: Array<{ text: string; scene: string; action?: string }> }): ExampleBook {
  const pages: ExamplePage[] = [
    { type: "front-matter", frontMatterKind: "title", text: input.title, image: art(input.slug, 1), scene: "title-page" },
    { type: "front-matter", frontMatterKind: "dedication", text: input.dedication, image: "", scene: "dedication" },
    { type: "front-matter", frontMatterKind: "belongs", text: `This book belongs to ${input.recipientName}.`, image: "", scene: "belongs" },
  ];
  input.beats.forEach((beat, index) => {
    pages.push({ type: "story", text: beat.text, image: art(input.slug, pages.length + 1), scene: beat.scene });
    if (beat.action) {
      pages.push({ type: "action", text: beat.action, caption: beat.action, image: art(input.slug, pages.length + 1), scene: `${beat.scene}-action` });
    }
    void index;
  });
  pages.push({ type: "end", text: "The End", image: "", scene: "end" });
  return { ...input, pageCount: pages.length, placeholderArt: input.slug !== "dads-sky-day", pages };
}

export const EXAMPLE_BOOKS: ExampleBook[] = [
  book({
    slug: "dads-sky-day",
    title: "Dad's Sky Day",
    about: "Dad, an adult skydiver, and his child Mia",
    occasion: "A brave family adventure",
    theme: "Adventure",
    style: "animated-movie",
    age: "4-7 years",
    summary: "Mia watches Dad jump from a plane, fall through the clouds, and float home under a bright canopy.",
    featured: true,
    occasions: ["fathers-day", "birthday"],
    recipientName: "Mia",
    subject: "Dad",
    bookLength: "24 pages",
    dedication: "For Mia, who cheered the loudest on landing day.",
    beats: [
      { text: "Before sunrise, Dad packed his parachute on the kitchen table. Mia counted the straps with him, one by one.", scene: "kitchen-pack" },
      { text: "At the airfield, the little plane waited with its door open. Dad knelt down and promised he would wave from the sky.", scene: "airfield" },
      { text: "The plane climbed above the fields. Dad sat by the open door, wind tugging at his jumpsuit, and grinned.", scene: "plane-climb" },
      { text: "Then Dad tipped forward into the bright blue air. The plane grew small, and the whole world opened underneath him.", scene: "exit", action: "Here we go!" },
      { text: "Dad spread his arms and flew on his belly through the rushing wind. Clouds raced past like soft white hills.", scene: "freefall", action: "Woohoo!" },
      { text: "He checked the little altimeter on his wrist. The numbers spun, and Dad stayed calm and steady.", scene: "altimeter", action: "Steady!" },
      { text: "Dad reached back and pulled. The canopy bloomed above him with a happy snap, orange and gold against the sky.", scene: "canopy", action: "Pop!" },
      { text: "Now the world was quiet. Dad steered left, then right, floating over the river and the tiny roads.", scene: "steer" },
      { text: "Far below, Mia jumped up and down beside the landing circle. She could see Dad's orange canopy coming home.", scene: "mia-watches" },
      { text: "Dad flared the canopy and landed softly in the grass. He scooped Mia up, still laughing from the jump.", scene: "landing" },
      { text: "That night Mia drew the plane, the clouds, and Dad under his bright wing. Bravery, she decided, can look like joy.", scene: "drawing" },
      { text: "Dad kissed the top of her head. Tomorrow they would pack the parachute again, and Mia would count every strap.", scene: "goodnight" },
      { text: "Some adventures happen high above the fields. The best part is coming home to the people waiting on the grass.", scene: "sunset-field" },
      { text: "Mia fell asleep holding her drawing. In her dream, the orange canopy floated gently over their house.", scene: "dream" },
      { text: "And every time Dad looked up at a clear sky, he remembered Mia's cheer from the landing circle.", scene: "clear-sky" },
      { text: "The sky was big, the jump was brave, and the landing was full of love.", scene: "closing-sky" },
    ],
  }),
  book({
    slug: "grandpas-life-story",
    title: "Grandpa's Life Story",
    about: "Grandpa Luis and his grandchild Noah",
    occasion: "A family legacy",
    theme: "Family Heritage",
    style: "animated-movie",
    age: "4-7 years",
    summary: "Noah listens as Grandpa Luis tells how a boy with a red wagon grew into the grandfather who still saves the best stories for bedtime.",
    featured: true,
    occasions: ["grandparents", "fathers-day"],
    recipientName: "Noah",
    subject: "Grandpa Luis",
    bookLength: "24 pages",
    dedication: "For Noah, who asks for one more story.",
    beats: [
      { text: "Grandpa Luis kept a red wagon in the garage. When he was a boy, that wagon carried apples, tools, and his little sister.", scene: "red-wagon" },
      { text: "He grew up near a river and learned to skip stones farther than anyone on the bank.", scene: "river-stones", action: "Splash!" },
      { text: "As a young man he fixed radios at a shop with a bell on the door. Customers said he could hear a song inside a broken wire.", scene: "radio-shop" },
      { text: "He met Grandma Rosa at a summer dance. They shared one slice of cake and talked until the lanterns went out.", scene: "summer-dance", action: "What a night!" },
      { text: "They built a small house with a porch swing. Grandpa planted tomatoes, and Grandma painted the front door blue.", scene: "blue-door" },
      { text: "When Noah's parent was little, Grandpa pushed the same red wagon to the park every Saturday.", scene: "park-wagon" },
      { text: "Grandpa taught that careful hands and kind words can fix more than radios.", scene: "kind-words", action: "Well done!" },
      { text: "Now Noah sits on the porch swing and asks, 'What happened next?' Grandpa always has another true story.", scene: "porch-swing" },
      { text: "One rainy afternoon they opened a box of old photographs. Grandpa named every face and every street.", scene: "photo-box" },
      { text: "Noah learned that a life story is not only big days. It is also ordinary Tuesdays spent with people you love.", scene: "tuesday" },
      { text: "They pulled the red wagon to the garden and filled it with tomatoes for the neighbors.", scene: "tomato-wagon", action: "Look at that!" },
      { text: "Grandpa laughed when a tomato rolled away. 'Even a good harvest needs a little chase,' he said.", scene: "tomato-chase" },
      { text: "At bedtime Grandpa's voice grew soft. The river, the dance, and the blue door all fit inside one quiet room.", scene: "bedtime-story" },
      { text: "Noah promised to remember the stories and to tell them gently, the way Grandpa did.", scene: "promise" },
      { text: "The red wagon stayed by the garage, ready for the next Saturday.", scene: "wagon-ready" },
      { text: "Grandpa's life was long and kind, and Noah was part of the newest chapter.", scene: "newest-chapter" },
    ],
  }),
  book({
    slug: "the-lake-trip",
    title: "The Week We Went to the Lake",
    about: "The Rivera family on a lake trip",
    occasion: "A family trip",
    theme: "Travel Adventure",
    style: "animated-movie",
    age: "4-7 years",
    summary: "The Rivera family drives to a blue lake, learns to paddle, and comes home with sandy shoes and a story everyone still tells.",
    featured: true,
    occasions: ["birthday"],
    recipientName: "Lila",
    subject: "the Rivera family",
    bookLength: "24 pages",
    dedication: "For Lila, our best co-pilot.",
    beats: [
      { text: "The car was packed before breakfast. Lila buckled in with a map, a snack bag, and a very serious job: watching for the lake.", scene: "packed-car" },
      { text: "They sang the same song twice and stopped for peaches at a roadside stand.", scene: "peach-stand", action: "Road trip!" },
      { text: "When the road curved, the lake appeared, wide and blue, with pine trees standing all around it.", scene: "lake-appears", action: "There it is!" },
      { text: "The cabin smelled like wood and sunscreen. Lila chose the bunk by the window.", scene: "cabin" },
      { text: "Dad blew up the little boat while Mom checked the life jackets twice.", scene: "life-jackets" },
      { text: "On the water, Lila paddled hard. The boat wobbled, then glided, and a dragonfly landed on the bow.", scene: "paddle", action: "We did it!" },
      { text: "They found a quiet cove and ate peaches with their feet in the cold water.", scene: "cove-peaches" },
      { text: "In the afternoon a sudden rain tapped the cabin roof. They played cards and waited for the sun.", scene: "rain-cards" },
      { text: "After the rain, the lake shone like glass. A heron stood still in the shallows.", scene: "heron" },
      { text: "At dusk they built a small fire and toasted bread on sticks. The stars came out one by one.", scene: "campfire" },
      { text: "Lila whispered that this was the best day. Mom said the best day was the one they were sharing.", scene: "best-day" },
      { text: "On the last morning they skipped stones and counted to seven.", scene: "skip-stones", action: "Seven!" },
      { text: "The drive home felt shorter. Lila fell asleep with sand still in her shoes.", scene: "drive-home" },
      { text: "At home they hung the map on the fridge, with a blue crayon circle around the lake.", scene: "map-fridge" },
      { text: "Whenever someone said 'remember the lake,' the whole family smiled at once.", scene: "remember-lake" },
      { text: "The trip was over, and the story was just beginning.", scene: "story-begins" },
    ],
  }),
  book({
    slug: "pepper-comes-home",
    title: "Pepper Comes Home",
    about: "A new dog named Pepper and the child who chose her",
    occasion: "A new pet",
    theme: "Family Adventure",
    style: "animated-movie",
    age: "0-3 years",
    summary: "Sam brings home a small brown dog named Pepper, and the house slowly fills with walks, naps, and muddy paws.",
    featured: false,
    occasions: ["birthday", "new-baby"],
    recipientName: "Sam",
    subject: "Pepper the dog",
    bookLength: "24 pages",
    dedication: "For Sam, Pepper's favorite person.",
    beats: [
      { text: "The shelter door opened, and a small brown dog wagged her whole body. Sam whispered, 'Her name is Pepper.'", scene: "shelter" },
      { text: "On the ride home Pepper sat in Sam's lap and watched the houses go by.", scene: "car-ride" },
      { text: "At home Pepper sniffed every rug, every shoe, and the sunny spot by the window.", scene: "sniff-house" },
      { text: "The first night she cried a little. Sam sat beside the crate and hummed until Pepper fell asleep.", scene: "first-night" },
      { text: "In the morning Pepper found her bowl and ate breakfast with happy crunches.", scene: "breakfast", action: "Yum!" },
      { text: "Sam clipped on a red leash. Pepper bounced all the way to the corner and back.", scene: "first-walk", action: "Let's go!" },
      { text: "A squirrel ran up a tree. Pepper barked once, then looked at Sam as if to say, did you see that?", scene: "squirrel", action: "Woof!" },
      { text: "After the walk, Pepper drank a whole bowl of water and flopped onto Sam's feet.", scene: "flop" },
      { text: "Bath day was splashy. Soap bubbles landed on Sam's nose, and Pepper shook water everywhere.", scene: "bath", action: "Splash!" },
      { text: "Pepper learned to sit for a treat and to bring her rope toy back, most of the time.", scene: "sit-treat" },
      { text: "When Sam felt shy at the park, Pepper leaned against Sam's legs and waited.", scene: "park-lean" },
      { text: "They met a neighbor, and Pepper wagged hello with her whole back half.", scene: "neighbor" },
      { text: "Rainy days meant indoor fetch down the hallway. The rope toy flew, and Pepper flew after it.", scene: "hallway-fetch" },
      { text: "At bedtime Pepper circled twice and slept at the foot of Sam's bed.", scene: "bedtime-dog" },
      { text: "The house was louder now, and warmer, and full of muddy paw prints by the door.", scene: "paw-prints" },
      { text: "Pepper was home, and Sam was her person.", scene: "home" },
    ],
  }),
  book({
    slug: "moms-night-shift",
    title: "Mom's Night Shift",
    about: "Mom, a nurse, and her child June",
    occasion: "A parent's job",
    theme: "Career Story",
    style: "animated-movie",
    age: "4-7 years",
    summary: "June learns what Mom does on the night shift at the hospital, and why coming home for breakfast is its own kind of hero story.",
    featured: false,
    occasions: ["mothers-day"],
    recipientName: "June",
    subject: "Mom",
    bookLength: "24 pages",
    dedication: "For June, who saves Mom the corner piece of toast.",
    beats: [
      { text: "While other houses turned off their lights, Mom tied her shoes and packed a lunch for the night shift.", scene: "night-prep" },
      { text: "She kissed June goodnight and promised to be home when the toast popped up.", scene: "goodnight-kiss" },
      { text: "At the hospital, Mom washed her hands and checked the board with everyone's names.", scene: "hospital-board" },
      { text: "She brought water, fixed blankets, and listened when a patient felt scared.", scene: "patient-care", action: "You're safe." },
      { text: "A monitor beeped. Mom stayed calm, called the team, and helped until the room was steady again.", scene: "monitor", action: "We've got this!" },
      { text: "On her break she looked at a photo of June and smiled into her tea.", scene: "break-photo" },
      { text: "She taught a new nurse how to read the chart and how to speak softly in the hall.", scene: "teach-nurse" },
      { text: "Near dawn the sky outside the window turned pale gold.", scene: "dawn-window", action: "Almost morning!" },
      { text: "Mom finished her notes, hung up her badge, and drove home through quiet streets.", scene: "drive-home-mom" },
      { text: "June was waiting in pajamas. The toast popped up, just as Mom had promised.", scene: "toast", action: "You're home!" },
      { text: "Mom told June that helping people is careful work, not magic, and that rest matters too.", scene: "careful-work" },
      { text: "They ate breakfast together while the neighborhood woke up.", scene: "breakfast-together" },
      { text: "Then Mom slept, and June drew a hospital with a gold morning sky.", scene: "june-draws" },
      { text: "At school June said, 'My mom works nights so people can feel safe.'", scene: "school-share" },
      { text: "That evening Mom tied her shoes again. June saved the corner piece of toast for morning.", scene: "save-toast" },
      { text: "Night shift, morning toast, and a child who understood the work.", scene: "understood" },
    ],
  }),
];

export const OCCASIONS = [
  { slug: "fathers-day", title: "Father's Day books", blurb: "Turn Dad's adventures, work, and everyday courage into a book a child can hold." },
  { slug: "mothers-day", title: "Mother's Day books", blurb: "Celebrate Mom's care, work, and love with a story made for bedtime." },
  { slug: "birthday", title: "Birthday books", blurb: "A birthday keepsake about a real person, trip, pet, or family moment." },
  { slug: "new-baby", title: "New baby books", blurb: "Welcome a new baby with a gentle story the whole family can read together." },
  { slug: "grandparents", title: "Grandparent books", blurb: "Save a grandparent's life story in language a child can understand." },
] as const;

export function getExampleBook(slug: string): ExampleBook | undefined {
  return EXAMPLE_BOOKS.find((book) => book.slug === slug);
}

export function examplesForOccasion(slug: string): ExampleBook[] {
  return EXAMPLE_BOOKS.filter((book) => book.occasions.includes(slug));
}
