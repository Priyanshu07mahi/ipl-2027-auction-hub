import {
  collection,
  doc,
  Firestore,
  getDoc,
  getDocs,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  ActivityItem,
  AuctionPlayer,
  AuctionPlayerStatus,
  AvailabilityTag,
  LiveAuctionDoc,
  PlayerRole,
  SquadPlayer,
  SupportStaffMember,
  TeamDoc,
} from "@/types/ipl";

function staffMember(
  teamCode: string,
  index: number,
  role: string,
  name: string
): SupportStaffMember {
  return {
    id: `staff-${teamCode.toLowerCase()}-${index}`,
    role,
    name,
    photoUrl: "",
  };
}

function retainedPlayer(
  teamCode: string,
  name: string,
  role: PlayerRole,
  country = "India",
  priceLakh = 0
): SquadPlayer {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return {
    id: `ret-${teamCode.toLowerCase()}-${slug}`,
    name,
    role,
    country,
    overseas: country.toLowerCase() !== "india",
    priceLakh,
    acquiredType: "RETAINED",
    imageUrl: "",
    status: "ACTIVE",
    availabilityTag: "AVAILABLE",
  };
}

function tradedPlayer(
  teamCode: string,
  name: string,
  role: PlayerRole,
  tradedFromTeam: string,
  priceLakh = 0,
  country = "India"
): SquadPlayer {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return {
    id: `ret-${teamCode.toLowerCase()}-${slug}`,
    name,
    role,
    country,
    overseas: country.toLowerCase() !== "india",
    priceLakh,
    acquiredType: "TRADED",
    isTraded: true,
    tradedFromTeam,
    replacementNote: `Traded from ${tradedFromTeam}`,
    imageUrl: "",
    status: "ACTIVE",
    availabilityTag: "AVAILABLE",
  };
}

export const INITIAL_IPL_2027_TEAMS: TeamDoc[] = [
  {
    code: "LSG",
    name: "Lucknow Super Giants",
    shortName: "LSG",
    primaryColor: "#0057E2",
    secondaryColor: "#F97316",
    purseRemainingLakh: 4745,
    slotsRemaining: 7,
    overseasSlotsRemaining: 3,
    squad: [
      retainedPlayer("LSG", "Abdul Samad", "Batter"),
      retainedPlayer("LSG", "Aiden Markram", "Batter", "South Africa"),
      retainedPlayer("LSG", "Akash Singh", "Fast Bowler"),
      retainedPlayer("LSG", "Akshat Raghuwanshi", "Batter"),
      retainedPlayer("LSG", "Arjun Tendulkar", "All-Rounder"),
      retainedPlayer("LSG", "Arshin Kulkarni", "All-Rounder"),
      retainedPlayer("LSG", "Ayush Badoni", "Batter"),
      retainedPlayer("LSG", "Digvesh Rathi", "Spinner"),
      retainedPlayer("LSG", "Josh Inglis", "Wicketkeeper", "Australia"),
      tradedPlayer("LSG", "Kuldeep Yadav", "Spinner", "DC", 1350),
      retainedPlayer("LSG", "Mayank Yadav", "Fast Bowler"),
      retainedPlayer("LSG", "Mitchell Marsh", "All-Rounder", "Australia"),
      retainedPlayer("LSG", "Mohsin Khan", "Fast Bowler"),
      retainedPlayer("LSG", "Mukul Choudhary", "Wicketkeeper"),
      retainedPlayer("LSG", "Nicholas Pooran", "Wicketkeeper", "West Indies"),
      retainedPlayer("LSG", "Prince Yadav", "Fast Bowler"),
      tradedPlayer("LSG", "Sam Curran", "All-Rounder", "RR", 0, "England"),
      retainedPlayer("LSG", "Shahbaz Ahmed", "All-Rounder"),
    ],
    supportStaff: [
      staffMember("LSG", 1, "Head Coach", "Justin Langer"),
      staffMember("LSG", 2, "Batting Coach", "G Jayakumar"),
      staffMember("LSG", 3, "Fast Bowling Coach", "Bharat Arun"),
      staffMember("LSG", 4, "Spin Bowling Coach", "Carl Crowe"),
      staffMember("LSG", 5, "Fielding Coach", "Abhay Sharma"),
    ],
  },
  {
    code: "KKR",
    name: "Kolkata Knight Riders",
    shortName: "KKR",
    primaryColor: "#3A225D",
    secondaryColor: "#D4AF37",
    purseRemainingLakh: 4165,
    slotsRemaining: 8,
    overseasSlotsRemaining: 3,
    squad: [
      retainedPlayer("KKR", "Angkrish Raghuvanshi", "Batter"),
      retainedPlayer("KKR", "Anukul Roy", "All-Rounder"),
      retainedPlayer("KKR", "Cameron Green", "All-Rounder", "Australia"),
      retainedPlayer("KKR", "Finn Allen", "Wicketkeeper", "New Zealand"),
      retainedPlayer("KKR", "Harshit Rana", "Fast Bowler"),
      retainedPlayer("KKR", "Kartik Tyagi", "Fast Bowler"),
      retainedPlayer("KKR", "Manish Pandey", "Batter"),
      retainedPlayer("KKR", "Prashant Solanki", "Spinner"),
      retainedPlayer("KKR", "Ramandeep Singh", "All-Rounder"),
      retainedPlayer("KKR", "Rinku Singh", "Batter"),
      retainedPlayer("KKR", "Rovman Powell", "Batter", "West Indies"),
      retainedPlayer("KKR", "Sarthak Ranjan", "Batter"),
      retainedPlayer("KKR", "Saurabh Dubey", "Fast Bowler"),
      retainedPlayer("KKR", "Sunil Narine", "Spinner", "West Indies"),
      retainedPlayer("KKR", "Tim Seifert", "Wicketkeeper", "New Zealand"),
      retainedPlayer("KKR", "Vaibhav Arora", "Fast Bowler"),
      retainedPlayer("KKR", "Varun Chakaravarthy", "Spinner"),
    ],
    supportStaff: [
      staffMember("KKR", 1, "Head Coach", "Abhishek Nayar"),
      staffMember("KKR", 2, "Assistant Coach", "Shane Watson"),
      staffMember("KKR", 3, "Bowling Coach", "Tim Southee"),
      staffMember("KKR", 4, "Power-Hitting Coach", "Andre Russell"),
      staffMember("KKR", 5, "Fielding Coach", "Dishant Yagnik"),
      staffMember("KKR", 6, "Mentor", "Dwayne Bravo"),
    ],
  },
  {
    code: "SRH",
    name: "Sunrisers Hyderabad",
    shortName: "SRH",
    primaryColor: "#F26522",
    secondaryColor: "#1F2937",
    purseRemainingLakh: 4015,
    slotsRemaining: 7,
    overseasSlotsRemaining: 3,
    squad: [
      retainedPlayer("SRH", "Abhishek Sharma", "All-Rounder"),
      retainedPlayer("SRH", "Aniket Verma", "Batter"),
      retainedPlayer("SRH", "Brydon Carse", "Fast Bowler", "England"),
      retainedPlayer("SRH", "Eshan Malinga", "Fast Bowler", "Sri Lanka"),
      retainedPlayer("SRH", "Harsh Dubey", "All-Rounder"),
      retainedPlayer("SRH", "Heinrich Klaasen", "Wicketkeeper", "South Africa"),
      retainedPlayer("SRH", "Ishan Kishan", "Wicketkeeper"),
      tradedPlayer("SRH", "Khaleel Ahmed", "Fast Bowler", "CSK"),
      retainedPlayer("SRH", "Krains Fuletra", "Spinner"),
      tradedPlayer("SRH", "Nathan Ellis", "Fast Bowler", "CSK", 0, "Australia"),
      retainedPlayer("SRH", "Nitish Kumar Reddy", "All-Rounder"),
      retainedPlayer("SRH", "Pat Cummins", "Fast Bowler", "Australia"),
      retainedPlayer("SRH", "Praful Hinge", "Fast Bowler"),
      retainedPlayer("SRH", "Sakib Hussain", "Fast Bowler"),
      retainedPlayer("SRH", "Salil Arora", "Wicketkeeper"),
      retainedPlayer("SRH", "Shivang Kumar", "All-Rounder"),
      retainedPlayer("SRH", "Smaran Ravichandran", "Batter"),
      tradedPlayer("SRH", "T Natarajan", "Fast Bowler", "DC"),
    ],
    supportStaff: [
      staffMember("SRH", 1, "Head Coach", "Daniel Vettori"),
      staffMember("SRH", 2, "Bowling Coach", "Varun Aaron"),
      staffMember("SRH", 3, "Spin Consultant", "Muttiah Muralidaran"),
      staffMember("SRH", 4, "Assistant Coach", "James Franklin"),
      staffMember("SRH", 5, "Assistant Coach", "Simon Helmot"),
      staffMember("SRH", 6, "Batting Coach", ""),
    ],
  },
  {
    code: "DC",
    name: "Delhi Capitals",
    shortName: "DC",
    primaryColor: "#004C93",
    secondaryColor: "#EF1B23",
    purseRemainingLakh: 3950,
    slotsRemaining: 9,
    overseasSlotsRemaining: 4,
    squad: [
      retainedPlayer("DC", "Ashutosh Sharma", "Batter"),
      retainedPlayer("DC", "Auqib Nabi", "Fast Bowler"),
      retainedPlayer("DC", "Axar Patel", "All-Rounder"),
      retainedPlayer("DC", "David Miller", "Batter", "South Africa"),
      retainedPlayer("DC", "KL Rahul", "Wicketkeeper"),
      retainedPlayer("DC", "Kyle Jamieson", "Fast Bowler", "New Zealand"),
      retainedPlayer("DC", "Lungi Ngidi", "Fast Bowler", "South Africa"),
      retainedPlayer("DC", "Madhav Tiwari", "All-Rounder"),
      retainedPlayer("DC", "Mukesh Kumar", "Fast Bowler"),
      retainedPlayer("DC", "Prithvi Shaw", "Batter"),
      tradedPlayer("DC", "Rishabh Pant", "Wicketkeeper", "LSG", 1500),
      retainedPlayer("DC", "Sameer Rizvi", "Batter"),
      retainedPlayer("DC", "Tripurana Vijay", "All-Rounder"),
      retainedPlayer("DC", "Tristan Stubbs", "Wicketkeeper", "South Africa"),
      retainedPlayer("DC", "Vipraj Nigam", "Spinner"),
      tradedPlayer("DC", "Zeeshan Ansari", "Spinner", "SRH"),
    ],
    supportStaff: [
      staffMember("DC", 1, "Head Coach", "Sourav Ganguly"),
      staffMember("DC", 2, "Batting & Assistant Coach", "Yuvraj Singh"),
      staffMember("DC", 3, "Fast Bowling Coach", "Chaminda Vaas"),
      staffMember("DC", 4, "Spin Bowling Coach", "Amit Mishra"),
      staffMember("DC", 5, "Fielding Coach", "John Mooney"),
    ],
  },
  {
    code: "MI",
    name: "Mumbai Indians",
    shortName: "MI",
    primaryColor: "#004BA0",
    secondaryColor: "#D1AB3E",
    purseRemainingLakh: 3025,
    slotsRemaining: 9,
    overseasSlotsRemaining: 2,
    squad: [
      tradedPlayer("MI", "Arshdeep Singh", "Fast Bowler", "PBKS", 1800),
      retainedPlayer("MI", "Ashwani Kumar", "Fast Bowler"),
      retainedPlayer("MI", "Corbin Bosch", "All-Rounder", "South Africa"),
      retainedPlayer("MI", "Jasprit Bumrah", "Fast Bowler"),
      retainedPlayer("MI", "Mitchell Santner", "Spinner", "New Zealand"),
      retainedPlayer("MI", "Naman Dhir", "All-Rounder"),
      retainedPlayer("MI", "Quinton de Kock", "Wicketkeeper", "South Africa"),
      retainedPlayer("MI", "Raghu Sharma", "Spinner"),
      retainedPlayer("MI", "Raj Angad Bawa", "All-Rounder"),
      retainedPlayer("MI", "Rohit Sharma", "Batter"),
      retainedPlayer("MI", "Ryan Rickelton", "Wicketkeeper", "South Africa"),
      retainedPlayer("MI", "Shardul Thakur", "Fast Bowler"),
      retainedPlayer("MI", "Sherfane Rutherford", "Batter", "West Indies"),
      retainedPlayer("MI", "Suryakumar Yadav", "Batter"),
      retainedPlayer("MI", "Tilak Varma", "Batter"),
      retainedPlayer("MI", "Will Jacks", "All-Rounder", "England"),
    ],
    supportStaff: [
      staffMember("MI", 1, "Head Coach", "Kieron Pollard"),
      staffMember("MI", 2, "Batting Coach", "Robin Uthappa"),
      staffMember("MI", 3, "Bowling Coach", "Mitchell McClenaghan"),
      staffMember("MI", 4, "Bowling Coach", "Dhawal Kulkarni"),
      staffMember("MI", 5, "Fielding Coach", "T. Dilip"),
      staffMember("MI", 6, "Mentor", "Sachin Tendulkar"),
    ],
  },
  {
    code: "CSK",
    name: "Chennai Super Kings",
    shortName: "CSK",
    primaryColor: "#EAB308",
    secondaryColor: "#0284C7",
    purseRemainingLakh: 3405,
    slotsRemaining: 7,
    overseasSlotsRemaining: 3,
    squad: [
      retainedPlayer("CSK", "Akeal Hosein", "Spinner", "West Indies"),
      retainedPlayer("CSK", "Anshul Kamboj", "Fast Bowler"),
      retainedPlayer("CSK", "Ayush Mhatre", "Batter"),
      retainedPlayer("CSK", "Dewald Brevis", "Batter", "South Africa"),
      retainedPlayer("CSK", "Gurjapneet Singh", "Fast Bowler"),
      tradedPlayer("CSK", "Jack Edwards", "All-Rounder", "SRH", 0, "Australia"),
      retainedPlayer("CSK", "Jamie Overton", "All-Rounder", "England"),
      retainedPlayer("CSK", "Kartik Sharma", "Wicketkeeper"),
      retainedPlayer("CSK", "Mukesh Choudhary", "Fast Bowler"),
      retainedPlayer("CSK", "Noor Ahmad", "Spinner", "Afghanistan"),
      retainedPlayer("CSK", "Rahul Chahar", "Spinner"),
      retainedPlayer("CSK", "Ramakrishna Ghosh", "All-Rounder"),
      retainedPlayer("CSK", "Ruturaj Gaikwad", "Batter"),
      retainedPlayer("CSK", "Sanju Samson", "Wicketkeeper"),
      retainedPlayer("CSK", "Sarfaraz Khan", "Batter"),
      retainedPlayer("CSK", "Shivam Dube", "All-Rounder"),
      retainedPlayer("CSK", "Shreyas Gopal", "Spinner"),
      retainedPlayer("CSK", "Urvil Patel", "Wicketkeeper"),
    ],
    supportStaff: [
      staffMember("CSK", 1, "Head Coach", "Zaheer Khan"),
      staffMember("CSK", 2, "Bowling Coach", "Mohit Sharma"),
      staffMember("CSK", 3, "Fielding Coach", "James Foster"),
      staffMember("CSK", 4, "Assistant Coach", "Albie Morkel"),
      staffMember("CSK", 5, "Assistant Coach", "Gareth Batty"),
      staffMember("CSK", 6, "Assistant Coach", "Sridharan Sriram"),
      staffMember("CSK", 7, "Mentor", "MS Dhoni"),
    ],
  },
  {
    code: "RR",
    name: "Rajasthan Royals",
    shortName: "RR",
    primaryColor: "#EA1A85",
    secondaryColor: "#004BA0",
    purseRemainingLakh: 2705,
    slotsRemaining: 6,
    overseasSlotsRemaining: 3,
    squad: [
      retainedPlayer("RR", "Riyan Parag", "All-Rounder"),
      retainedPlayer("RR", "Ravindra Jadeja", "All-Rounder"),
      retainedPlayer("RR", "Dhruv Jurel", "Wicketkeeper"),
      retainedPlayer("RR", "Shubman Dubey", "Batter"),
      retainedPlayer("RR", "Donovan Ferreira", "Wicketkeeper", "South Africa"),
      retainedPlayer("RR", "Yashasvi Jaiswal", "Batter"),
      retainedPlayer("RR", "Aman Rao", "Batter"),
      retainedPlayer("RR", "Lhuan-dre Pretorius", "Wicketkeeper", "South Africa"),
      retainedPlayer("RR", "Yash Punja", "Spinner"),
      retainedPlayer("RR", "Dasun Shanaka", "All-Rounder", "Sri Lanka"),
      retainedPlayer("RR", "Vaibhav Sooryavanshi", "Batter"),
      retainedPlayer("RR", "Jofra Archer", "Fast Bowler", "England"),
      tradedPlayer("RR", "Mohammed Shami", "Fast Bowler", "LSG"),
      retainedPlayer("RR", "Ravi Bishnoi", "Spinner"),
      retainedPlayer("RR", "Nandre Burger", "Fast Bowler", "South Africa"),
      tradedPlayer("RR", "Manimaran Siddharth", "Spinner", "LSG"),
      retainedPlayer("RR", "Sushant Mishra", "Fast Bowler"),
      retainedPlayer("RR", "Brijesh Sharma", "Fast Bowler"),
      retainedPlayer("RR", "Sandeep Sharma", "Fast Bowler"),
    ],
    supportStaff: [
      staffMember("RR", 1, "Head Coach & Director of Cricket", "Kumar Sangakkara"),
      staffMember("RR", 2, "Batting Coach", "Vikram Rathour"),
      staffMember("RR", 3, "Fast Bowling Coach", "Shane Bond"),
      staffMember("RR", 4, "Assistant Coach", "Trevor Penney"),
      staffMember("RR", 5, "Bowling/Fielding Coach", ""),
    ],
  },
  {
    code: "PBKS",
    name: "Punjab Kings",
    shortName: "PBKS",
    primaryColor: "#DD1F2D",
    secondaryColor: "#CBD5E1",
    purseRemainingLakh: 1860,
    slotsRemaining: 6,
    overseasSlotsRemaining: 2,
    squad: [
      retainedPlayer("PBKS", "Shreyas Iyer", "Batter"),
      retainedPlayer("PBKS", "Marcus Stoinis", "All-Rounder", "Australia"),
      tradedPlayer("PBKS", "Hardik Pandya", "All-Rounder", "MI", 1800),
      retainedPlayer("PBKS", "Shashank Singh", "Batter"),
      retainedPlayer("PBKS", "Prabhsimran Singh", "Wicketkeeper"),
      retainedPlayer("PBKS", "Harpreet Brar", "Spinner"),
      retainedPlayer("PBKS", "Priyansh Arya", "Batter"),
      retainedPlayer("PBKS", "Yuzvendra Chahal", "Spinner"),
      retainedPlayer("PBKS", "Harnoor Pannu", "Batter"),
      retainedPlayer("PBKS", "Azmatullah Omarzai", "All-Rounder", "Afghanistan"),
      retainedPlayer("PBKS", "Yash Thakur", "Fast Bowler"),
      retainedPlayer("PBKS", "V Vyshak", "Fast Bowler"),
      retainedPlayer("PBKS", "Vishnu Vinod", "Wicketkeeper"),
      retainedPlayer("PBKS", "Ben Dwarshuis", "Fast Bowler", "Australia"),
      retainedPlayer("PBKS", "Cooper Connolly", "All-Rounder", "Australia"),
      retainedPlayer("PBKS", "Musheer Khan", "All-Rounder"),
      retainedPlayer("PBKS", "Xavier Bartlett", "Fast Bowler", "Australia"),
      tradedPlayer("PBKS", "Gurnoor Brar", "Fast Bowler", "GT"),
    ],
    supportStaff: [
      staffMember("PBKS", 1, "Head Coach", "Ricky Ponting"),
      staffMember("PBKS", 2, "Fast Bowling Coach", "Paras Mhambrey"),
      staffMember("PBKS", 3, "Fielding Coach", "Rajiv Kumar"),
      staffMember("PBKS", 4, "Batting Coach", ""),
      staffMember("PBKS", 5, "Spin Bowling Coach", ""),
    ],
  },
  {
    code: "RCB",
    name: "Royal Challengers Bengaluru",
    shortName: "RCB",
    primaryColor: "#DC2626",
    secondaryColor: "#1E293B",
    purseRemainingLakh: 1415,
    slotsRemaining: 5,
    overseasSlotsRemaining: 1,
    squad: [
      retainedPlayer("RCB", "Rajat Patidar", "Batter"),
      retainedPlayer("RCB", "Virat Kohli", "Batter"),
      retainedPlayer("RCB", "Jitesh Sharma", "Wicketkeeper"),
      retainedPlayer("RCB", "Bhuvneshwar Kumar", "Fast Bowler"),
      retainedPlayer("RCB", "Krunal Pandya", "All-Rounder"),
      retainedPlayer("RCB", "Josh Hazlewood", "Fast Bowler", "Australia"),
      retainedPlayer("RCB", "Phil Salt", "Wicketkeeper", "England"),
      retainedPlayer("RCB", "Tim David", "Batter", "Australia"),
      retainedPlayer("RCB", "Romario Shepherd", "All-Rounder", "West Indies"),
      retainedPlayer("RCB", "Devdutt Padikkal", "Batter"),
      retainedPlayer("RCB", "Nuwan Thushara", "Fast Bowler", "Sri Lanka"),
      retainedPlayer("RCB", "Venkatesh Iyer", "All-Rounder"),
      retainedPlayer("RCB", "Jacob Duffy", "Fast Bowler", "New Zealand"),
      retainedPlayer("RCB", "Jordan Cox", "Wicketkeeper", "England"),
      retainedPlayer("RCB", "Rasikh Dar", "Fast Bowler"),
      retainedPlayer("RCB", "Suyash Sharma", "Spinner"),
      retainedPlayer("RCB", "Vicky Ostwal", "Spinner"),
      retainedPlayer("RCB", "Abhinandan Singh", "Fast Bowler"),
      retainedPlayer("RCB", "Kanishk Chouhan", "All-Rounder"),
      retainedPlayer("RCB", "Yash Dayal", "Fast Bowler"),
    ],
    supportStaff: [
      staffMember("RCB", 1, "Head Coach", "Andy Flower"),
      staffMember("RCB", 2, "Batting Coach & Mentor", "Dinesh Karthik"),
      staffMember("RCB", 3, "Bowling Coach", "Omkar Salvi"),
      staffMember("RCB", 4, "Assistant Coach", "Richard Halsall"),
      staffMember("RCB", 5, "Fielding Coach", ""),
    ],
  },
  {
    code: "GT",
    name: "Gujarat Titans",
    shortName: "GT",
    primaryColor: "#1E293B",
    secondaryColor: "#C5A028",
    purseRemainingLakh: 875,
    slotsRemaining: 3,
    overseasSlotsRemaining: 2,
    squad: [
      retainedPlayer("GT", "Shubman Gill", "Batter"),
      retainedPlayer("GT", "Sai Sudharsan", "Batter"),
      retainedPlayer("GT", "Jos Buttler", "Wicketkeeper", "England"),
      tradedPlayer("GT", "Suryansh Shedge", "All-Rounder", "PBKS"),
      retainedPlayer("GT", "R. Sai Kishore", "Spinner"),
      retainedPlayer("GT", "Mohammed Siraj", "Fast Bowler"),
      retainedPlayer("GT", "Washington Sundar", "All-Rounder"),
      retainedPlayer("GT", "Rashid Khan", "Spinner", "Afghanistan"),
      retainedPlayer("GT", "Kumar Kushagra", "Wicketkeeper"),
      retainedPlayer("GT", "Jayant Yadav", "Spinner"),
      retainedPlayer("GT", "Arshad Khan", "All-Rounder"),
      retainedPlayer("GT", "Kagiso Rabada", "Fast Bowler", "South Africa"),
      retainedPlayer("GT", "Prasidh Krishna", "Fast Bowler"),
      retainedPlayer("GT", "Jason Holder", "All-Rounder", "West Indies"),
      retainedPlayer("GT", "Nishant Sindhu", "All-Rounder"),
      retainedPlayer("GT", "Manav Suthar", "Spinner"),
      retainedPlayer("GT", "Rahul Tewatia", "All-Rounder"),
      retainedPlayer("GT", "Anuj Rawat", "Wicketkeeper"),
      retainedPlayer("GT", "Glenn Phillips", "All-Rounder", "New Zealand"),
      retainedPlayer("GT", "Ashok Sharma", "Fast Bowler"),
      tradedPlayer("GT", "Harshal Patel", "Fast Bowler", "SRH"),
      retainedPlayer("GT", "Tom Banton", "Wicketkeeper", "England"),
    ],
    supportStaff: [
      staffMember("GT", 1, "Head Coach", "Ashish Nehra"),
      staffMember("GT", 2, "Batting Coach", "Matthew Hayden"),
      staffMember("GT", 3, "Assistant Coach", "Parthiv Patel"),
      staffMember("GT", 4, "Assistant Coach", "Vijay Dahiya"),
      staffMember("GT", 5, "Bowling Coach", ""),
      staffMember("GT", 6, "Fielding Coach", ""),
    ],
  },
];

const VALID_ROLES: PlayerRole[] = [
  "Batter",
  "All-Rounder",
  "Wicketkeeper",
  "Fast Bowler",
  "Spinner",
];

const VALID_AVAILABILITY_TAGS: AvailabilityTag[] = [
  "AVAILABLE",
  "PARTIAL",
  "UNCERTAIN",
  "LATE_ADDITION",
];

const VALID_PLAYER_STATUSES: AuctionPlayerStatus[] = [
  "UPCOMING",
  "LIVE",
  "SOLD",
  "UNSOLD",
  "OPTED_OUT",
];

const KNOWN_SPINNERS = new Set(
  [
    "mujeeb ur rahman",
    "maheesh theekshana",
    "allah mohammad ghazanfar",
    "arab gul",
    "mayank markande",
    "kumar kartikeya",
    "vignesh puthur",
    "mohit rathee",
    "hrithik shokeen",
    "jhathavedh subramanyan",
    "tanush kotian",
    "praveen dubey",
    "jishan adil",
    "badal rawat",
    "bailapudi yeswanth",
    "gurdeep singh sodhi",
    "kartik chadha",
    "satvik deswal",
    "shivam shukla",
    "amit kumar",
    "karthik b nair",
    "rahul bhutra",
    "rohan bhutra",
    "vishal nishad",
    "aniket rahal",
    "jassinder singh",
    "jikku bright",
    "khairullah nikmal",
    "mayur patel",
    "ramesh kumar",
    "tejpreet singh",
  ]
);

const OVERSEAS_COUNTRY_BY_NAME: Record<string, string> = {
  "tom balkin": "Australia",
  "jj basson": "South Africa",
  "matthew de villiers": "South Africa",
  "gideon peters": "South Africa",
  "khairullah nikmal": "Afghanistan",
  "amshi de silva": "USA",
  "jakeem pollard": "West Indies",
  "andries gous": "USA",
  "jordan thompson": "England",
  "paul walter": "England",
  "eathan bosch": "South Africa",
  "roston chase": "West Indies",
  "james coles": "England",
  "connor esterhuizen": "South Africa",
  "dian forrester": "South Africa",
  "chris green": "Australia",
  "arab gul": "Afghanistan",
  "sineth jayawardena": "Sri Lanka",
  "shamar joseph": "West Indies",
  "dilshan madushanka": "Sri Lanka",
  "kwena maphaka": "South Africa",
  "nqobani mokoena": "South Africa",
  "nkobani mokoena": "South Africa",
  "blessing muzarabani": "Zimbabwe",
  "pathum nissanka": "Sri Lanka",
  "matthew potts": "England",
  "jason smith": "South Africa",
  "shamar springer": "West Indies",
  "will sutherland": "Australia",
  "reece topley": "England",
  "lizaad williams": "South Africa",
  "ottneil baartman": "South Africa",
  "ottniel baartman": "South Africa",
  "dushmantha chameera": "Sri Lanka",
  "nikhil chaudhary": "Australia",
  "duan jansen": "South Africa",
  "kusal mendis": "Sri Lanka",
  "mohammad nabi": "Afghanistan",
  "nathan smith": "New Zealand",
  "maheesh theekshana": "Sri Lanka",
  "blair tickner": "New Zealand",
  "dunith wellalage": "Sri Lanka",
  "matthew fisher": "New Zealand",
  "zak foulkes": "New Zealand",
  "billy stanlake": "Australia",
  "matthew forde": "West Indies",
  "allah mohammad ghazanfar": "Afghanistan",
  "richard gleeson": "England",
  "riley meredith": "Australia",
  "keemo paul": "West Indies",
  "daniel sams": "Australia",
  "jayden seales": "West Indies",
  "david wiese": "South Africa",
  "sonny baker": "England",
  "mahli beardman": "Australia",
  "trent boult": "New Zealand",
  "michael bracewell": "New Zealand",
  "gerald coetzee": "South Africa",
  "tom curran": "England",
  "fazalhaq farooqi": "Afghanistan",
  "jake fraser-mcgurk": "Australia",
  "wanindu hasaranga": "Sri Lanka",
  "shimron hetmyer": "West Indies",
  "shai hope": "West Indies",
  "bevon jacobs": "New Zealand",
  "spencer johnson": "Australia",
  "dan lawrence": "England",
  "adam milne": "New Zealand",
  "daryl mitchell": "New Zealand",
  "wiaan mulder": "South Africa",
  "anrich nortje": "South Africa",
  "will o'rourke": "New Zealand",
  "matheesha pathirana": "Sri Lanka",
  "rachin ravindra": "New Zealand",
  "ben stokes": "England",
  "mujeeb ur rahman": "Afghanistan",
  "devon conway": "New Zealand",
  "rahmanullah gurbaz": "Afghanistan",
  "taskin ahmed": "Bangladesh",
  "nahid rana": "Bangladesh",
  "hasan mahmud": "Bangladesh",
  "shamim hossain": "Bangladesh",
};

function normalizeRole(rawRole: unknown, playerName = ""): PlayerRole {
  if (typeof rawRole !== "string") {
    throw new Error("Each player must include a valid role string.");
  }
  const trimmed = rawRole.trim();
  const exact = VALID_ROLES.find(
    (r) => r.toLowerCase() === trimmed.toLowerCase()
  );
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  if (lower.includes("wicket") || lower === "wk") return "Wicketkeeper";
  if (lower.includes("all")) return "All-Rounder";
  if (lower.includes("spin")) return "Spinner";
  if (lower === "bowler") {
    return KNOWN_SPINNERS.has(playerName.trim().toLowerCase())
      ? "Spinner"
      : "Fast Bowler";
  }
  if (lower.includes("fast") || lower.includes("pace")) return "Fast Bowler";
  if (lower.includes("bat")) return "Batter";

  throw new Error(
    `Invalid role "${trimmed}". Expected one of: ${VALID_ROLES.join(", ")}.`
  );
}

function normalizeAvailabilityTag(rawTag: unknown): AvailabilityTag {
  if (typeof rawTag !== "string" || !rawTag.trim()) return "AVAILABLE";
  const upper = rawTag.trim().toUpperCase();
  if (VALID_AVAILABILITY_TAGS.includes(upper as AvailabilityTag)) {
    return upper as AvailabilityTag;
  }
  throw new Error(
    `Invalid availabilityTag "${rawTag}". Expected one of: ${VALID_AVAILABILITY_TAGS.join(", ")}.`
  );
}

function deriveSetInfo(
  basePriceLakh: number,
  role: PlayerRole
): { setNo: number; setCode: string } {
  if (basePriceLakh >= 75) {
    switch (role) {
      case "Batter":
        return { setNo: 1, setCode: basePriceLakh >= 200 ? "M1" : "BA1" };
      case "All-Rounder":
        return { setNo: 2, setCode: "AL1" };
      case "Wicketkeeper":
        return { setNo: 3, setCode: "WK1" };
      case "Fast Bowler":
        return { setNo: 4, setCode: "FA1" };
      case "Spinner":
        return { setNo: 5, setCode: "SP1" };
    }
  }
  switch (role) {
    case "Batter":
      return { setNo: 6, setCode: "UBA1" };
    case "All-Rounder":
      return { setNo: 7, setCode: "UAL1" };
    case "Wicketkeeper":
      return { setNo: 8, setCode: "UWK1" };
    case "Fast Bowler":
      return { setNo: 9, setCode: "UFA1" };
    case "Spinner":
      return { setNo: 10, setCode: "USP1" };
  }
}

function parsePriceToLakh(rawPrice: string): number {
  const crMatch = rawPrice.match(/₹?\s*([0-9]+(?:\.[0-9]+)?)\s*Cr/i);
  if (crMatch) {
    return Math.round(parseFloat(crMatch[1]) * 100);
  }
  const lakhMatch = rawPrice.match(/₹?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:L|Lakh)/i);
  if (lakhMatch) {
    return Math.round(parseFloat(lakhMatch[1]));
  }
  const numMatch = rawPrice.match(/([0-9]+(?:\.[0-9]+)?)/);
  if (numMatch) {
    const val = parseFloat(numMatch[1]);
    return val <= 10 ? Math.round(val * 100) : Math.round(val);
  }
  return 30;
}

function createSlugId(srNo: number, name: string, index: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `p-${srNo}-${slug || index}`;
}

function normalizeJsonPlayerRecords(parsed: unknown[]): AuctionPlayer[] {
  return parsed.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Player entry at index ${index} must be an object.`);
    }
    const record = item as Record<string, unknown>;

    const name = typeof record.name === "string" ? record.name.trim() : "";
    if (!name) {
      throw new Error(`Player at index ${index} is missing a "name" string.`);
    }

    const overseasCountry = OVERSEAS_COUNTRY_BY_NAME[name.toLowerCase()];
    const country =
      typeof record.country === "string" && record.country.trim()
        ? record.country.trim()
        : overseasCountry ?? "India";

    const overseas =
      typeof record.overseas === "boolean"
        ? record.overseas
        : country.toLowerCase() !== "india";

    const srNo =
      typeof record.srNo === "number" && Number.isFinite(record.srNo)
        ? Math.round(record.srNo)
        : index + 1;

    const role = normalizeRole(record.role ?? "Batter", name);

    const basePriceLakh =
      typeof record.basePriceLakh === "number" &&
      Number.isFinite(record.basePriceLakh) &&
      record.basePriceLakh >= 0
        ? Math.round(record.basePriceLakh)
        : 30;

    const derivedSet = deriveSetInfo(basePriceLakh, role);
    const setNo =
      typeof record.setNo === "number" && Number.isFinite(record.setNo)
        ? Math.round(record.setNo)
        : derivedSet.setNo;

    const setCode =
      typeof record.setCode === "string" && record.setCode.trim()
        ? record.setCode.trim()
        : derivedSet.setCode;

    const optedIn = typeof record.optedIn === "boolean" ? record.optedIn : true;

    let status: AuctionPlayerStatus = optedIn ? "UPCOMING" : "OPTED_OUT";
    if (
      typeof record.status === "string" &&
      VALID_PLAYER_STATUSES.includes(record.status as AuctionPlayerStatus)
    ) {
      status = record.status as AuctionPlayerStatus;
    }

    const availabilityTag = normalizeAvailabilityTag(record.availabilityTag);
    const availabilityNote =
      typeof record.availabilityNote === "string" &&
      record.availabilityNote.trim()
        ? record.availabilityNote.trim()
        : undefined;

    const imageUrl =
      typeof record.imageUrl === "string" ? record.imageUrl.trim() : "";

    const id =
      typeof record.id === "string" && record.id.trim()
        ? record.id.trim()
        : createSlugId(srNo, name, index);

    const player: AuctionPlayer = {
      id,
      srNo,
      setNo,
      setCode,
      name,
      country,
      overseas,
      role,
      basePriceLakh,
      status,
      optedIn,
      availabilityTag,
      soldTo: null,
      soldPriceLakh: null,
      imageUrl,
      ...(availabilityNote ? { availabilityNote } : {}),
      ...(typeof record.isOnTheSpotAddition === "boolean"
        ? { isOnTheSpotAddition: record.isOnTheSpotAddition }
        : {}),
    };

    return player;
  });
}

function parseIplTableText(rawText: string): AuctionPlayer[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const players: AuctionPlayer[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Tab-separated single-line row: "1\tBevon Jacobs\tBatter\t₹2 Cr"
    if (line.includes("\t")) {
      const parts = line
        .split("\t")
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 4 && /^\d+$/.test(parts[0])) {
        const srNo = parseInt(parts[0], 10);
        const name = parts[1];
        const role = normalizeRole(parts[2], name);
        const basePriceLakh = parsePriceToLakh(parts[3]);
        const overseasCountry = OVERSEAS_COUNTRY_BY_NAME[name.toLowerCase()];
        const country = overseasCountry ?? "India";
        const overseas = Boolean(overseasCountry);
        const { setNo, setCode } = deriveSetInfo(basePriceLakh, role);

        players.push({
          id: createSlugId(srNo, name, players.length),
          srNo,
          setNo,
          setCode,
          name,
          country,
          overseas,
          role,
          basePriceLakh,
          status: "UPCOMING",
          optedIn: true,
          availabilityTag: "AVAILABLE",
          soldTo: null,
          soldPriceLakh: null,
          imageUrl: "",
        });
        continue;
      }
    }

    // Multi-line block: Rank / Player Name / Role / ₹X Cr
    if (
      /^\d+$/.test(line) &&
      i + 3 < lines.length &&
      /₹|[0-9.]+\s*Cr/i.test(lines[i + 3])
    ) {
      const srNo = parseInt(line, 10);
      const name = lines[i + 1];
      const rawRole = lines[i + 2];
      const rawPrice = lines[i + 3];

      const role = normalizeRole(rawRole, name);
      const basePriceLakh = parsePriceToLakh(rawPrice);
      const overseasCountry = OVERSEAS_COUNTRY_BY_NAME[name.toLowerCase()];
      const country = overseasCountry ?? "India";
      const overseas = Boolean(overseasCountry);
      const { setNo, setCode } = deriveSetInfo(basePriceLakh, role);

      players.push({
        id: createSlugId(srNo, name, players.length),
        srNo,
        setNo,
        setCode,
        name,
        country,
        overseas,
        role,
        basePriceLakh,
        status: "UPCOMING",
        optedIn: true,
        availabilityTag: "AVAILABLE",
        soldTo: null,
        soldPriceLakh: null,
        imageUrl: "",
      });
      i += 3;
    }
  }

  if (players.length === 0) {
    throw new Error(
      "Could not parse input as a JSON player array or iplt20.com player table (Rank, Player Name, Role, ₹X Cr)."
    );
  }

  return players;
}

/**
 * Parses either a JSON array of player objects OR direct copy-pasted text
 * from iplt20.com/auction/2027/to-be-auctioned.
 */
export function parseIplTableOrJson(rawInput: string): AuctionPlayer[] {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Input is empty. Paste JSON or iplt20.com table text.");
  }

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error(
        "Invalid JSON syntax. Please check your player array JSON."
      );
    }

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error("JSON must be a non-empty array of player objects.");
    }

    return normalizeJsonPlayerRecords(parsed);
  }

  return parseIplTableText(trimmed);
}

export async function seedInitialTeamsAndState(
  db: Firestore,
  options?: { skipActivityLog?: boolean }
): Promise<void> {
  const existingImageById = new Map<string, string>();
  const existingImageByName = new Map<string, string>();
  const existingLogoByCode = new Map<string, string>();
  const existingLeadershipByCode = new Map<
    string,
    { captainId: string | null; viceCaptainId: string | null }
  >();
  const existingSupportStaffByCode = new Map<string, SupportStaffMember[]>();

  const [teamsSnap, playersSnap] = await Promise.all([
    getDocs(collection(db, "teams")),
    getDocs(collection(db, "players")),
  ]);

  teamsSnap.forEach((tDoc) => {
    const tData = tDoc.data() as Partial<TeamDoc>;
    if (typeof tData.logoUrl === "string" && tData.logoUrl.trim()) {
      existingLogoByCode.set(tDoc.id, tData.logoUrl.trim());
    }
    existingLeadershipByCode.set(tDoc.id, {
      captainId: tData.captainId ?? null,
      viceCaptainId: tData.viceCaptainId ?? null,
    });
    if (Array.isArray(tData.supportStaff)) {
      existingSupportStaffByCode.set(tDoc.id, tData.supportStaff);
    }
    if (Array.isArray(tData.squad)) {
      for (const sp of tData.squad) {
        const url = sp.imageUrl?.trim();
        if (!url) continue;
        existingImageById.set(sp.id, url);
        existingImageByName.set(sp.name.trim().toLowerCase(), url);
      }
    }
  });

  playersSnap.forEach((pDoc) => {
    const pData = pDoc.data() as Partial<AuctionPlayer>;
    const url = pData.imageUrl?.trim();
    if (!url || !pData.name) return;
    existingImageById.set(pDoc.id, url);
    if (!existingImageByName.has(pData.name.trim().toLowerCase())) {
      existingImageByName.set(pData.name.trim().toLowerCase(), url);
    }
  });

  const batch = writeBatch(db);
  const now = Date.now();

  for (const team of INITIAL_IPL_2027_TEAMS) {
    const teamRef = doc(db, "teams", team.code);
    const preservedSquad = team.squad.map((sp) => {
      const preservedUrl =
        existingImageById.get(sp.id) ??
        existingImageByName.get(sp.name.trim().toLowerCase()) ??
        sp.imageUrl;
      return preservedUrl ? { ...sp, imageUrl: preservedUrl } : { ...sp };
    });
    const preservedLogo = existingLogoByCode.get(team.code) ?? team.logoUrl ?? null;
    const prevLead = existingLeadershipByCode.get(team.code);
    const activeById = new Map(
      preservedSquad.filter((p) => p.status === "ACTIVE").map((p) => [p.id, p])
    );
    const captainPlayer = prevLead?.captainId
      ? activeById.get(prevLead.captainId) ?? null
      : null;
    const viceCaptainPlayer =
      prevLead?.viceCaptainId && prevLead.viceCaptainId !== captainPlayer?.id
        ? activeById.get(prevLead.viceCaptainId) ?? null
        : null;

    const preservedSupportStaff =
      existingSupportStaffByCode.get(team.code) ?? team.supportStaff ?? [];

    batch.set(teamRef, {
      ...team,
      logoUrl: preservedLogo,
      captainId: captainPlayer ? captainPlayer.id : null,
      captainName: captainPlayer ? captainPlayer.name : null,
      viceCaptainId: viceCaptainPlayer ? viceCaptainPlayer.id : null,
      viceCaptainName: viceCaptainPlayer ? viceCaptainPlayer.name : null,
      supportStaff: preservedSupportStaff,
      squad: preservedSquad,
    });
  }

  const liveRef = doc(db, "auction_state", "live");
  const initialLiveState: LiveAuctionDoc = {
    status: "WAITING",
    playerId: null,
    playerName: null,
    role: null,
    country: null,
    overseas: false,
    imageUrl: null,
    basePriceLakh: 0,
    currentBidLakh: 0,
    leadingTeam: null,
    bidHistory: [],
    breakInfo: null,
    auctionPhase: "NORMAL",
    acceleratedStartedAt: null,
    auctionStartedAt: null,
    trumpetCue: null,
    updatedAt: now,
  };
  batch.set(liveRef, initialLiveState);

  if (!options?.skipActivityLog) {
    const activityRef = doc(collection(db, "activity_feed"));
    const systemEvent: ActivityItem = {
      id: activityRef.id,
      type: "SYSTEM",
      title: "IPL 2027 Franchises Seeded",
      description:
        "Initialized all 10 IPL franchises with verified pre-auction squads, purses, squad slots, and WAITING auction stage.",
      createdAt: now,
    };
    batch.set(activityRef, systemEvent);
  }

  await batch.commit();
}

export async function importPlayersFromJson(
  db: Firestore,
  rawInput: string
): Promise<{ importedCount: number }> {
  const normalizedPlayers = parseIplTableOrJson(rawInput);

  const CHUNK_SIZE = 450;
  for (let i = 0; i < normalizedPlayers.length; i += CHUNK_SIZE) {
    const chunk = normalizedPlayers.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const player of chunk) {
      const playerRef = doc(db, "players", player.id);
      batch.set(playerRef, player);
    }
    await batch.commit();
  }

  const feedBatch = writeBatch(db);
  const activityRef = doc(collection(db, "activity_feed"));
  const event: ActivityItem = {
    id: activityRef.id,
    type: "SYSTEM",
    title: "Player Pool Imported",
    description: `Imported ${normalizedPlayers.length} player${normalizedPlayers.length === 1 ? "" : "s"} into the auction pool.`,
    createdAt: Date.now(),
  };
  feedBatch.set(activityRef, event);
  await feedBatch.commit();

  return { importedCount: normalizedPlayers.length };
}

/**
 * Safely removes retired Liam Livingstone from live Firestore `teams/CSK`
 * via updateDoc and sets purseRemainingLakh: 3405, slotsRemaining: 7,
 * overseasSlotsRemaining: 3 (or +600L/+1/+1 if purse already shifted) while
 * preserving CSK's logoUrl and leaving all other 9 teams untouched.
 */
export async function syncCskLivingstoneRetirement(
  db: Firestore
): Promise<{ updated: boolean }> {
  const cskRef = doc(db, "teams", "CSK");
  const cskSnap = await getDoc(cskRef);
  if (!cskSnap.exists()) {
    throw new Error("teams/CSK does not exist in Firestore yet.");
  }

  const csk = cskSnap.data() as TeamDoc;
  const hasLivingstone = csk.squad.some(
    (sp) => sp.name.trim().toLowerCase() === "liam livingstone"
  );
  const needsPreAuctionPurseFix =
    csk.purseRemainingLakh === 2805 && csk.squad.length <= 19;

  if (!hasLivingstone && !needsPreAuctionPurseFix) {
    return { updated: false };
  }

  const nextSquad = csk.squad.filter(
    (sp) => sp.name.trim().toLowerCase() !== "liam livingstone"
  );

  const nextPurse =
    csk.purseRemainingLakh === 2805
      ? 3405
      : hasLivingstone
        ? csk.purseRemainingLakh + 600
        : csk.purseRemainingLakh;
  const nextSlots =
    csk.slotsRemaining === 6 && csk.purseRemainingLakh === 2805
      ? 7
      : hasLivingstone
        ? csk.slotsRemaining + 1
        : csk.slotsRemaining;
  const nextOsSlots =
    csk.overseasSlotsRemaining === 2 && csk.purseRemainingLakh === 2805
      ? 3
      : hasLivingstone
        ? csk.overseasSlotsRemaining + 1
        : csk.overseasSlotsRemaining;

  const activeIds = new Set(
    nextSquad.filter((sp) => sp.status === "ACTIVE").map((sp) => sp.id)
  );
  const nextCaptainId =
    csk.captainId && activeIds.has(csk.captainId) ? csk.captainId : null;
  const nextCaptainName = nextCaptainId
    ? nextSquad.find((sp) => sp.id === nextCaptainId)?.name ?? null
    : null;
  const nextVcId =
    csk.viceCaptainId &&
    activeIds.has(csk.viceCaptainId) &&
    csk.viceCaptainId !== nextCaptainId
      ? csk.viceCaptainId
      : null;
  const nextVcName = nextVcId
    ? nextSquad.find((sp) => sp.id === nextVcId)?.name ?? null
    : null;

  await updateDoc(cskRef, {
    squad: nextSquad,
    purseRemainingLakh: nextPurse,
    slotsRemaining: nextSlots,
    overseasSlotsRemaining: nextOsSlots,
    captainId: nextCaptainId,
    captainName: nextCaptainName,
    viceCaptainId: nextVcId,
    viceCaptainName: nextVcName,
  });

  return { updated: true };
}

/**
 * Populates `supportStaff` on any existing Firestore `teams/{code}` document
 * that does not have a `supportStaff` array yet, leaving all squads, purses,
 * logos, and existing staff edits intact.
 */
export async function syncMissingSupportStaff(
  db: Firestore
): Promise<{ updatedTeams: number }> {
  const teamsSnap = await getDocs(collection(db, "teams"));
  const defaultByCode = new Map(
    INITIAL_IPL_2027_TEAMS.map((t) => [t.code, t.supportStaff ?? []])
  );

  const batch = writeBatch(db);
  let updatedTeams = 0;

  teamsSnap.forEach((tDoc) => {
    const tData = tDoc.data() as Partial<TeamDoc>;
    if (!Array.isArray(tData.supportStaff)) {
      const seedStaff = defaultByCode.get(tDoc.id);
      if (seedStaff) {
        batch.update(tDoc.ref, { supportStaff: seedStaff });
        updatedTeams += 1;
      }
    }
  });

  if (updatedTeams > 0) {
    await batch.commit();
  }

  return { updatedTeams };
}

interface KnownIpl2027TradeMeta {
  teamCode: string;
  playerName: string;
  fromTeam: string;
  priceLakh: number;
}

const KNOWN_IPL_2027_TRADES: KnownIpl2027TradeMeta[] = [
  { teamCode: "PBKS", playerName: "Hardik Pandya", fromTeam: "MI", priceLakh: 1800 },
  { teamCode: "MI", playerName: "Arshdeep Singh", fromTeam: "PBKS", priceLakh: 1800 },
  { teamCode: "DC", playerName: "Rishabh Pant", fromTeam: "LSG", priceLakh: 1500 },
  { teamCode: "LSG", playerName: "Kuldeep Yadav", fromTeam: "DC", priceLakh: 1350 },
  { teamCode: "CSK", playerName: "Jack Edwards", fromTeam: "SRH", priceLakh: 0 },
  { teamCode: "SRH", playerName: "Khaleel Ahmed", fromTeam: "CSK", priceLakh: 0 },
  { teamCode: "SRH", playerName: "Nathan Ellis", fromTeam: "CSK", priceLakh: 0 },
  { teamCode: "RR", playerName: "Mohammed Shami", fromTeam: "LSG", priceLakh: 0 },
  { teamCode: "RR", playerName: "Manimaran Siddharth", fromTeam: "LSG", priceLakh: 0 },
  { teamCode: "LSG", playerName: "Sam Curran", fromTeam: "RR", priceLakh: 0 },
  { teamCode: "GT", playerName: "Harshal Patel", fromTeam: "SRH", priceLakh: 0 },
  { teamCode: "SRH", playerName: "T Natarajan", fromTeam: "DC", priceLakh: 0 },
  { teamCode: "DC", playerName: "Zeeshan Ansari", fromTeam: "SRH", priceLakh: 0 },
  { teamCode: "PBKS", playerName: "Gurnoor Brar", fromTeam: "GT", priceLakh: 0 },
  { teamCode: "GT", playerName: "Suryansh Shedge", fromTeam: "PBKS", priceLakh: 0 },
];

/**
 * Safely fills missing IPL 2027 trade origin metadata on unedited pre-auction
 * squad entries and reconciles the unedited Gurnoor Brar (GT -> PBKS) /
 * Suryansh Shedge (PBKS -> GT) swap without overwriting manual admin edits.
 */
export async function syncIpl2027TradedPlayers(
  db: Firestore
): Promise<{ updatedTeams: number }> {
  const teamsSnap = await getDocs(collection(db, "teams"));
  const teamByCode = new Map<string, TeamDoc>();
  teamsSnap.forEach((tDoc) => {
    teamByCode.set(tDoc.id, tDoc.data() as TeamDoc);
  });

  const batch = writeBatch(db);
  const dirtyTeams = new Set<string>();

  // 1. Reconcile Gurnoor Brar (GT -> PBKS) & Suryansh Shedge (PBKS -> GT)
  // ONLY if still sitting untouched as RETAINED in their old seed teams
  const gtTeam = teamByCode.get("GT");
  const pbksTeam = teamByCode.get("PBKS");
  if (gtTeam && pbksTeam) {
    const brarInGt = gtTeam.squad.find(
      (sp) =>
        sp.name.trim().toLowerCase() === "gurnoor brar" &&
        sp.acquiredType === "RETAINED" &&
        !sp.tradedFromTeam
    );
    const shedgeInPbks = pbksTeam.squad.find(
      (sp) =>
        sp.name.trim().toLowerCase() === "suryansh shedge" &&
        sp.acquiredType === "RETAINED" &&
        !sp.tradedFromTeam
    );
    const brarAlreadyInPbks = pbksTeam.squad.some(
      (sp) => sp.name.trim().toLowerCase() === "gurnoor brar"
    );
    const shedgeAlreadyInGt = gtTeam.squad.some(
      (sp) => sp.name.trim().toLowerCase() === "suryansh shedge"
    );

    if (brarInGt && shedgeInPbks && !brarAlreadyInPbks && !shedgeAlreadyInGt) {
      gtTeam.squad = gtTeam.squad
        .filter((sp) => sp.id !== brarInGt.id)
        .concat({
          ...shedgeInPbks,
          id: "ret-gt-suryansh-shedge",
          acquiredType: "TRADED",
          isTraded: true,
          tradedFromTeam: "PBKS",
          replacementNote: "Traded from PBKS",
        });
      pbksTeam.squad = pbksTeam.squad
        .filter((sp) => sp.id !== shedgeInPbks.id)
        .concat({
          ...brarInGt,
          id: "ret-pbks-gurnoor-brar",
          acquiredType: "TRADED",
          isTraded: true,
          tradedFromTeam: "GT",
          replacementNote: "Traded from GT",
        });
      dirtyTeams.add("GT");
      dirtyTeams.add("PBKS");
    }
  }

  // 2. Fill missing trade origin metadata on unedited RETAINED rows
  for (const [code, team] of teamByCode.entries()) {
    let changed = false;
    const nextSquad = team.squad.map((sp) => {
      const normalized = sp.name.trim().toLowerCase();
      const match = KNOWN_IPL_2027_TRADES.find(
        (m) =>
          m.teamCode === code && m.playerName.trim().toLowerCase() === normalized
      );
      if (!match) return sp;

      // Do not overwrite manual admin edits (only fill unconfigured RETAINED rows
      // or TRADED rows that are missing tradedFromTeam)
      if (
        sp.acquiredType !== "RETAINED" &&
        !(sp.acquiredType === "TRADED" && !sp.tradedFromTeam)
      ) {
        return sp;
      }

      changed = true;
      return {
        ...sp,
        acquiredType: "TRADED" as const,
        isTraded: true,
        tradedFromTeam: sp.tradedFromTeam?.trim() || match.fromTeam,
        replacementNote:
          sp.replacementNote?.trim() || `Traded from ${match.fromTeam}`,
        priceLakh:
          sp.priceLakh > 0
            ? sp.priceLakh
            : match.priceLakh > 0
              ? match.priceLakh
              : 0,
      };
    });

    if (changed) {
      team.squad = nextSquad;
      dirtyTeams.add(code);
    }
  }

  for (const code of dirtyTeams) {
    const team = teamByCode.get(code);
    if (team) {
      batch.update(doc(db, "teams", code), { squad: team.squad });
    }
  }

  if (dirtyTeams.size > 0) {
    await batch.commit();
  }

  return { updatedTeams: dirtyTeams.size };
}
