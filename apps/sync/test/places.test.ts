import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import { unaddressed } from "../src/ats/connector.ts";
import type { Location } from "../src/ats/connector.ts";
import type { Geography } from "../src/geonames.ts";
import { locator } from "../src/places.ts";
import type { Located } from "../src/places.ts";

const geography: Geography = {
  cities: [
    ["St. Louis", "St. Louis", "Saint Louis", "US", "MO", 279_695],
    ["Saint-Louis", "Saint-Louis", "Saint Louis", "SN", "14", 254_171],
    ["San Francisco", "San Francisco", "San Fran", "US", "CA", 870_000],
    ["South San Francisco", "South San Francisco", "", "US", "CA", 66_000],
    ["New York City", "New York City", "Big Apple", "US", "NY", 8_800_000],
    ["Rochester", "Rochester", "", "US", "NY", 210_000],
    ["Portland", "Portland", "Portland,PDX", "US", "OR", 650_000],
    ["Portland", "Portland", "", "US", "NY", 1100],
    ["Portland", "Portland", "", "US", "ME", 68_000],
    ["Bastrop", "Bastrop", "", "US", "TX", 8000],
    ["Bastrop", "Bastrop", "", "US", "LA", 9000],
    ["Austin", "Austin", "Waterloo", "US", "TX", 960_000],
    ["Waterloo", "Waterloo", "", "CA", "08", 105_000],
    ["Waterloo", "Waterloo", "", "US", "IA", 68_000],
    ["Rome", "Rome", "Roma", "IT", "", 2_300_000],
    ["Roma", "Roma", "", "LS", "", 14_000],
    ["London", "London", "Londres", "GB", "ENG", 8_900_000],
    ["Evesham", "Evesham", "", "GB", "ENG", 23_000],
    ["Manchester", "Manchester", "", "GB", "ENG", 550_000],
    ["Oxford", "Oxford", "", "GB", "ENG", 150_000],
    ["Toronto", "Toronto", "", "CA", "08", 2_700_000],
    ["Vancouver", "Vancouver", "", "CA", "02", 660_000],
    ["Bengaluru", "Bengaluru", "Bangalore,Bengalooru", "IN", "19", 8_400_000],
    ["Berlin", "Berlin", "", "DE", "16", 3_400_000],
    ["Munich", "Munich", "Muenchen,München", "DE", "02", 1_500_000],
    ["Singapore", "Singapore", "", "SG", "", 5_600_000],
    ["San Mateo", "San Mateo", "", "US", "CA", 105_000],
    ["San Mateo", "San Mateo", "", "PH", "40", 270_000],
    ["Tokyo", "Tokyo", "", "JP", "40", 8_300_000],
    ["Kochi", "Kochi", "Cochin", "IN", "13", 634_000],
    ["Kochi", "Kochi", "", "JP", "20", 332_000],
    ["Hachioji", "Hachioji", "", "JP", "40", 580_000],
    ["Boston", "Boston", "", "US", "MA", 650_000],
    ["Boston", "Boston", "", "US", "NY", 8000],
    ["London", "London", "", "CA", "08", 420_000],
    ["Norwalk", "Norwalk", "", "US", "CA", 105_000],
    ["Norwalk", "Norwalk", "", "US", "CT", 88_000],
    ["Los Angeles", "Los Angeles", "L.A.", "US", "CA", 3_800_000],
    ["Ontario", "Ontario", "", "US", "CA", 175_000],
    ["Alexandria", "Alexandria", "", "EG", "", 5_200_000],
    ["Alexandria", "Alexandria", "", "US", "VA", 155_000],
    ["Stratford", "Stratford", "", "GB", "ENG", 51_000],
    ["East London", "East London", "", "ZA", "", 267_000],
    ["El Salvador", "El Salvador", "", "MX", "", 4000],
    ["San Jose", "San Jose", "", "US", "CA", 997_000],
    ["San José", "San Jose", "", "CR", "08", 335_000],
    ["Amsterdam", "Amsterdam", "", "NL", "07", 740_000],
    ["Perth", "Perth", "", "AU", "08", 2_100_000],
    ["Perm", "Perm", "", "RU", "", 1_000_000],
    ["Center", "Center", "", "US", "TX", 5000],
    ["Continental", "Continental", "", "US", "OH", 1100],
  ],
  countries: [
    ["SN", "SEN", "Senegal", 16_500_000, "AF", "XOF"],
    ["US", "USA", "United States", 331_000_000, "NA", "USD"],
    ["CA", "CAN", "Canada", 38_000_000, "NA", "CAD"],
    ["GB", "GBR", "United Kingdom", 67_000_000, "EU", "GBP"],
    ["DE", "DEU", "Germany", 83_000_000, "EU", "EUR"],
    ["NL", "NLD", "The Netherlands", 17_000_000, "EU", "EUR"],
    ["IN", "IND", "India", 1_400_000_000, "AS", "INR"],
    ["SG", "SGP", "Singapore", 5_600_000, "AS", "SGD"],
    ["JP", "JPN", "Japan", 125_000_000, "AS", "JPY"],
    ["PH", "PHL", "Philippines", 110_000_000, "AS", "PHP"],
    ["MA", "MAR", "Morocco", 37_000_000, "AF", "MAD"],
    ["IT", "ITA", "Italy", 59_000_000, "EU", "EUR"],
    ["LS", "LSO", "Lesotho", 2_000_000, "AF", "LSL"],
    ["EE", "EST", "Estonia", 1_300_000, "EU", "EUR"],
    ["PT", "PRT", "Portugal", 10_000_000, "EU", "EUR"],
    ["LA", "LAO", "Laos", 7_800_000, "AS", "LAK"],
    ["EG", "EGY", "Egypt", 110_000_000, "AF", "EGP"],
    ["ZA", "ZAF", "South Africa", 60_000_000, "AF", "ZAR"],
    ["MX", "MEX", "Mexico", 128_000_000, "NA", "MXN"],
    ["CO", "COL", "Colombia", 52_000_000, "SA", "COP"],
    ["SV", "SLV", "El Salvador", 6_300_000, "NA", "USD"],
    ["AR", "ARG", "Argentina", 46_000_000, "SA", "ARS"],
    ["AU", "AUS", "Australia", 26_000_000, "OC", "AUD"],
    ["BF", "BFA", "Burkina Faso", 22_000_000, "AF", "XOF"],
    ["CR", "CRI", "Costa Rica", 5_000_000, "NA", "CRC"],
    ["RU", "RUS", "Russia", 144_000_000, "EU", "RUB"],
    ["SS", "SSD", "South Sudan", 11_000_000, "AF", "SSP"],
  ],
  regions: [
    ["US.CA", "California", "California"],
    ["US.NY", "New York", "New York"],
    ["US.TX", "Texas", "Texas"],
    ["SN.14", "Saint-Louis", "Saint-Louis"],
    ["US.MO", "Missouri", "Missouri"],
    ["US.LA", "Louisiana", "Louisiana"],
    ["US.OR", "Oregon", "Oregon"],
    ["US.ME", "Maine", "Maine"],
    ["US.NJ", "New Jersey", "New Jersey"],
    ["US.MA", "Massachusetts", "Massachusetts"],
    ["US.DE", "Delaware", "Delaware"],
    ["US.CT", "Connecticut", "Connecticut"],
    ["US.IA", "Iowa", "Iowa"],
    ["US.NH", "New Hampshire", "New Hampshire"],
    ["US.OH", "Ohio", "Ohio"],
    ["US.WA", "Washington", "Washington"],
    ["US.VA", "Virginia", "Virginia"],
    ["GB.ENG", "England", "England"],
    ["CA.08", "Ontario", "Ontario"],
    ["CA.01", "Alberta", "Alberta"],
    ["CA.02", "British Columbia", "British Columbia"],
    ["CA.05", "Newfoundland and Labrador", "Newfoundland and Labrador"],
    ["IN.19", "Karnataka", "Karnataka"],
    ["DE.16", "State of Berlin", "State of Berlin"],
    ["DE.02", "Bavaria", "Bavaria"],
    ["JP.40", "Tokyo", "Tokyo"],
    ["JP.20", "Kochi", "Kochi"],
    ["IN.13", "Kerala", "Kerala"],
    ["PH.40", "Calabarzon", "Calabarzon"],
    ["NL.07", "North Holland", "North Holland"],
    ["AU.05", "South Australia", "South Australia"],
    ["AU.08", "Western Australia", "Western Australia"],
    ["BF.03", "Centre", "Centre"],
    ["CR.08", "San José", "San Jose"],
    ["PH.NCR", "National Capital Region", "National Capital Region"],
    ["SS.06", "Lakes", "Lakes"],
  ],
};

const bare = (names: readonly string[]) =>
  names.map((name) => unaddressed(name));

const seen = (...everywhere: readonly (readonly string[])[]) => {
  const onBoardWith = locator(geography)(everywhere.flatMap(bare));
  return (...postings: readonly (readonly Location[])[]) =>
    onBoardWith(postings.flat())(postings.at(-1) ?? []);
};

const onBoard = seen();

const among = (...postings: readonly (readonly string[])[]) =>
  onBoard(...postings.map(bare)).places;

const lastOf = ({ places }: Located) => places.map((place) => place.at(-1));

const moneyOf = (...names: readonly string[]) =>
  onBoard(bare(names)).currencies;

const inCountry = (name: string, country?: string) =>
  lastOf(onBoard([{ address: "", name, ...(country && { country }) }]));

const countrywide = (...names: readonly string[]) =>
  onBoard(bare(names)).countrywide;

const addressed = (name: string, address: string) =>
  lastOf(onBoard([{ address, name }]));

const named = (times: number, name: string) =>
  seen(...Array.from({ length: times }, () => [name]));

const labels = (...locations: readonly string[]) =>
  lastOf(onBoard(bare(locations)));

const SPELLINGS = {
  "Bengaluru, India": [
    "Bangalore",
    "Bengaluru, Karnataka, India",
    "IN - Bangalore",
  ],
  "London, UK": ["London", "London, England, United Kingdom", "UK - London"],
  "Munich, Germany": ["München", "Munich, Bavaria, Germany", "Muenchen, DE"],
  "New York, NY": [
    "NYC",
    "New York",
    "New York City, NY",
    "New York, New York",
  ],
  "San Francisco, CA": [
    "San Francisco",
    "San Francisco, California, United States",
    "SF Bay Area",
    "US-CA-San Francisco",
  ],
  Singapore: ["Singapore", "Singapore, Singapore", "SG - Singapore"],
  "United States": ["United States", "USA", "U.S.", "US"],
} as const;

const Spelled = Schema.Literals(
  Object.entries(SPELLINGS).flatMap(([label, spellings]) =>
    spellings.map((spelling) => `${label}\t${spelling}`)
  )
);

describe("locator", () => {
  it.prop(
    "reads every spelling of a place, however it is dressed, as that one place",
    {
      after: Schema.Literals(["", " HQ", " Office", " (Hybrid)", " - Remote"]),
      before: Schema.Literals(["", "Remote - ", "Hybrid: ", "On-site "]),
      spelled: Spelled,
    },
    ({ after, before, spelled }) => {
      const [label, spelling] = spelled.split("\t");
      expect(labels(`${before}${spelling}${after}`)).toStrictEqual([label]);
    }
  );

  it("writes each place as its region, country, state and city, leaving out what it lacks", () => {
    expect(
      among(["Austin, TX", "Singapore", "Texas", "Morocco"])
    ).toStrictEqual([
      ["Americas", "United States", "Texas", "Austin, TX"],
      ["Asia-Pacific", "Singapore"],
      ["Middle East & Africa", "Morocco"],
    ]);
    expect(among(["Munich"])).toStrictEqual([
      ["Europe", "Germany", "Bavaria, Germany", "Munich, Germany"],
    ]);
  });

  it("names the money of each country a posting is in, and none for a region", () => {
    expect(moneyOf("London", "Toronto", "Berlin")).toStrictEqual([
      "GBP",
      "CAD",
      "EUR",
    ]);
    expect(moneyOf("United Kingdom")).toStrictEqual(["GBP"]);
    expect(moneyOf("Europe")).toStrictEqual([]);
  });

  it("says a posting is countrywide when it names only countries or regions, and a city-state is a city", () => {
    expect(countrywide("United Kingdom", "Europe")).toBe(true);
    expect(countrywide("United Kingdom", "London")).toBe(false);
    expect(countrywide("Singapore")).toBe(false);
    expect(countrywide("Remote")).toBe(false);
  });

  it("does not take a country for the whole of it when the name goes on to an office, a town or a site there", () => {
    expect(
      [
        "US Headquarters",
        "Canada Office",
        "India - Mphil 3",
        "Tydal, Italy",
      ].map((name) => [lastOf(onBoard(bare([name]))), countrywide(name)])
    ).toStrictEqual([
      [["United States"], false],
      [["Canada"], false],
      [["India"], false],
      [["Italy"], false],
    ]);
    expect(
      ["UK with travel", "US - National", "Remote across Canada"].every(
        (name) => countrywide(name)
      )
    ).toBe(true);
  });

  it("distinguishes Saint Louis in Missouri from Saint-Louis in Senegal", () => {
    expect(
      addressed("Saint Louis", "Saint Louis, Missouri, United States")
    ).toStrictEqual(["St. Louis, MO"]);
    expect(inCountry("Saint-Louis, Senegal")).toStrictEqual([
      "Saint-Louis, Senegal",
    ]);
  });
  it("reads the address a board gives only when no name says where, and only its country when the job is remote", () => {
    expect(addressed("Acme HQ", "Austin, Texas, United States")).toStrictEqual([
      "Austin, TX",
    ]);
    expect(addressed("Remote", "Austin, Texas, United States")).toStrictEqual([
      "United States",
    ]);
    expect(addressed("Anywhere", "Austin, Texas, United States")).toStrictEqual(
      []
    );
    expect(
      lastOf(
        onBoard([
          { address: "Austin, Texas, United States", name: "Remote" },
          unaddressed("Berlin"),
        ])
      )
    ).toStrictEqual(["Berlin, Germany"]);
    const coded = onBoard([{ address: "", country: "PH", name: "17F Tower" }]);
    expect(lastOf(coded)).toStrictEqual(["Philippines"]);
    expect(coded.countrywide).toBe(false);
  });

  it("reads codes joined by dots", () => {
    expect(labels("USA.TX.Austin")).toStrictEqual(["Austin, TX"]);
    expect(labels("U.S.A.")).toStrictEqual(["United States"]);
  });

  it("lets a qualifier pick between cities of the same name", () => {
    expect(labels("Bastrop, TX")).toStrictEqual(["Bastrop, TX"]);
    expect(labels("Bastrop, LA")).toStrictEqual(["Bastrop, LA"]);
    expect(labels("Rochester, New York")).toStrictEqual(["Rochester, NY"]);
    expect(labels("Toronto, ON")).toStrictEqual(["Toronto, Canada"]);
    expect(labels("Toronto, CA")).toStrictEqual(["Toronto, Canada"]);
  });

  it("weighs a region named twice once", () => {
    expect(
      labels("San Francisco, CA, New York, NY, Portland, OR")
    ).toStrictEqual(["San Francisco, CA", "New York, NY", "Portland, OR"]);
  });

  it("takes a small town only when something says where it is", () => {
    expect(labels("Bastrop")).toStrictEqual([]);
    expect(labels("Starbase, TX")).toStrictEqual(["Starbase, TX"]);
    expect(labels("Evesham, NJ")).toStrictEqual(["Evesham, NJ"]);
    expect(labels("Lowell, MA")).toStrictEqual(["Lowell, MA"]);
    expect(labels("Chariot HQ, CA")).toStrictEqual(["California"]);
  });

  it("splits lists of places, but not on a state code", () => {
    expect(labels("London OR Berlin")).toStrictEqual([
      "London, UK",
      "Berlin, Germany",
    ]);
    expect(labels("Austin / NYC; London")).toStrictEqual([
      "Austin, TX",
      "New York, NY",
      "London, UK",
    ]);
    expect(labels("Canada (AB, BC)")).toStrictEqual([
      "Alberta, Canada",
      "British Columbia, Canada",
    ]);
  });

  it("reads a country code beside its country as that country", () => {
    expect(labels("DE-Germany-Remote")).toStrictEqual(["Germany"]);
    expect(labels("The Netherlands")).toStrictEqual(["Netherlands"]);
    expect(labels("UK", "Remote - United Kingdom")).toStrictEqual([
      "United Kingdom",
    ]);
  });

  it("reads the regions companies hire across as the four the site groups places in", () => {
    expect(labels("TOLA")).toStrictEqual(["United States"]);
    expect(labels("EMEA", "LATAM")).toStrictEqual(["Europe", "Americas"]);
    expect(labels("Asia Pacific", "Middle East")).toStrictEqual([
      "Asia-Pacific",
      "Middle East & Africa",
    ]);
  });

  it("reads North America as the United States and Canada, unless a country beside it says which", () => {
    for (const name of ["Remote, AMER", "NAMER", "North America (Remote)"]) {
      expect(labels(name)).toStrictEqual(["United States", "Canada"]);
    }
    expect(labels("Remote, Any, United States, AMER")).toStrictEqual([
      "United States",
    ]);
    expect(labels("South America, North America")).toStrictEqual([
      "United States",
      "Canada",
    ]);
  });

  it.each([
    ["MA-Boston", ["Boston, MA"]],
    ["CA, Norwalk", ["Norwalk, CA"]],
    ["VA-Perth", ["Perth, VA"]],
    ["DE - Berlin", ["Berlin, Germany"]],
    ["CA-Toronto", ["Toronto, Canada"]],
    ["CA - Toronto, Vancouver", ["Toronto, Canada", "Vancouver, Canada"]],
  ])("reads a code written before its town: %s", (name, places) => {
    expect(labels(name)).toStrictEqual(places);
  });

  it("reads a code that is a state's and a country's as the state when the town is in both", () => {
    expect(labels("Ontario, CA")).toStrictEqual(["Ontario, CA"]);
    expect(labels("London, CA")).toStrictEqual(["London, Canada"]);
  });

  it("reads a country's code inside a longer name, or after another place, as no country", () => {
    expect(labels("LS Tower")).toStrictEqual([]);
    expect(labels("LS - Remote")).toStrictEqual(["Lesotho"]);
    expect(labels("Office - Bangalore IT/BF Park")).toStrictEqual([
      "Bengaluru, India",
    ]);
    expect(labels("Amsterdam, SS")).toStrictEqual(["Amsterdam, Netherlands"]);
    expect(labels("Amsterdam, UK")).toStrictEqual([
      "Amsterdam, Netherlands",
      "United Kingdom",
    ]);
  });

  it("takes no second place from part of a longer name", () => {
    expect(labels("India - Bangalore (Perth Commerzone)")).toStrictEqual([
      "Bengaluru, India",
    ]);
    expect(labels("B16 - Lakes Perth Boston, MA")).toStrictEqual([
      "Boston, MA",
    ]);
    expect(labels("Toronto Canada, Perth, Boston MA")).toStrictEqual([
      "Toronto, Canada",
      "Perth, Australia",
      "Boston, MA",
    ]);
  });

  it("reads no place in what a location leaves out, nor in Eastern Standard Time", () => {
    expect(labels("United States (Excluding LA, CO)")).toStrictEqual([
      "United States",
    ]);
    expect(labels("Remote - EST")).toStrictEqual([]);
  });

  it("reads a code run on to the word remote", () => {
    expect(labels("REMOTENY", "REMOTEDEU")).toStrictEqual([
      "New York",
      "Germany",
    ]);
  });

  it("reads Manila's region by the names boards give it", () => {
    for (const name of ["NCR - WGC", "Metro Manila"]) {
      expect(labels(name)).toStrictEqual([
        "National Capital Region, Philippines",
      ]);
    }
  });

  it("keeps the most specific of a job's places, once each", () => {
    expect(
      labels("United States", "San Francisco", "SF", "California", "Remote")
    ).toStrictEqual(["San Francisco, CA"]);
  });

  it("reads a city's own name before another city's other name, unless that city is far bigger", () => {
    expect(labels("Waterloo")).toStrictEqual(["Waterloo, Canada"]);
    expect(labels("Roma")).toStrictEqual(["Rome, Italy"]);
    expect(labels("Portland")).toStrictEqual(["Portland, OR"]);
  });

  it("reads a state's name as the city it is named after", () => {
    expect(among(["Tokyo"])).toStrictEqual([
      ["Asia-Pacific", "Japan", "Tokyo, Japan", "Tokyo, Japan"],
    ]);
  });

  it("lets a town far smaller than its namesake take only the area written right after it, and not one that is a city too", () => {
    expect(labels("London, Ontario")).toStrictEqual(["London, Canada"]);
    expect(labels("London (Remote), Ontario")).toStrictEqual([
      "London, Canada",
    ]);
    expect(labels("Boston, Portland, NY")).toStrictEqual([
      "Boston, MA",
      "Portland, NY",
    ]);
    expect(labels("Canada, London")).toStrictEqual(["Canada", "London, UK"]);
    expect(labels("Boston, NY")).toStrictEqual(["Boston, NY"]);
    expect(labels("California - LA")).toStrictEqual(["Los Angeles, CA"]);
    expect(labels("San Francisco, Boston, New York")).toStrictEqual([
      "San Francisco, CA",
      "Boston, MA",
      "New York, NY",
    ]);
  });

  it("never lets a region say which city a name is", () => {
    expect(labels("Roma, Africa")).toStrictEqual([
      "Rome, Italy",
      "Middle East & Africa",
    ]);
  });

  it("reads a time zone's code as a place only when it is the only place named", () => {
    expect(labels("Remote - CT")).toStrictEqual(["Connecticut"]);
    expect(labels("Norwalk, CT")).toStrictEqual(["Norwalk, CT"]);
    expect(labels("US (EST)", "CT/PT Remote")).toStrictEqual(["United States"]);
  });

  it("reads a bare name as the city in a country the company names plainly elsewhere, and only then", () => {
    expect(among(["Austin, TX"], ["San Mateo"])).toStrictEqual([
      ["Americas", "United States", "California", "San Mateo, CA"],
    ]);
    expect(among(["Austin, TX"], ["Waterloo"])).toStrictEqual([
      ["Americas", "United States", "Iowa", "Waterloo, IA"],
    ]);
    expect(among(["Remote"], ["San Mateo"])).toStrictEqual([
      [
        "Asia-Pacific",
        "Philippines",
        "Calabarzon, Philippines",
        "San Mateo, Philippines",
      ],
    ]);
  });

  it("reads a bare name as the place of that name other companies name plainly, before a larger namesake outside the company's countries", () => {
    expect(lastOf(named(10, "Bastrop, TX")(bare(["Bastrop"])))).toStrictEqual([
      "Bastrop, TX",
    ]);
    expect(
      lastOf(named(10, "San Mateo, CA")(bare(["San Mateo"])))
    ).toStrictEqual(["San Mateo, CA"]);
    expect(
      lastOf(named(9, "San Mateo, CA")(bare(["San Mateo"])))
    ).toStrictEqual(["San Mateo, Philippines"]);
    expect(lastOf(named(10, "Portland, ME")(bare(["Portland"])))).toStrictEqual(
      ["Portland, OR"]
    );
    expect(lastOf(named(10, "Austin, TX")(bare(["Waterloo"])))).toStrictEqual([
      "Waterloo, Canada",
    ]);
    expect(
      lastOf(
        named(10, "San Mateo, Philippines")(
          bare(["United States"]),
          bare(["San Mateo"])
        )
      )
    ).toStrictEqual(["San Mateo, CA"]);
  });

  it("reads a city written with its state's code and country between slashes as that city", () => {
    expect(labels("Manchester / NJ / United Kingdom")).toStrictEqual([
      "Manchester, UK",
    ]);
    expect(labels("Remote / US / Canada")).toStrictEqual([
      "United States",
      "Canada",
    ]);
  });

  it("reads a bare name as the place of that name in the state or country of its address", () => {
    expect(labels("San Mateo")).toStrictEqual(["San Mateo, Philippines"]);
    expect(
      addressed("San Mateo", "San Mateo, California, United States")
    ).toStrictEqual(["San Mateo, CA"]);
    expect(
      addressed("San Mateo On-site", "Norwalk, California, United States")
    ).toStrictEqual(["San Mateo, CA"]);
    expect(
      addressed("San Francisco or San Mateo", "United States")
    ).toStrictEqual(["San Francisco, CA", "San Mateo, CA"]);
    expect(labels("Ontario")).toStrictEqual(["Ontario, Canada"]);
    expect(
      addressed("Ontario", "Ontario, California, United States")
    ).toStrictEqual(["Ontario, CA"]);
  });

  it("reads a town too small to guess, or dwarfed by its namesake, once its address names it", () => {
    expect(labels("Bastrop")).toStrictEqual([]);
    expect(addressed("Bastrop", "Bastrop, Texas, United States")).toStrictEqual(
      ["Bastrop, TX"]
    );
    expect(addressed("London", "London, Ontario, Canada")).toStrictEqual([
      "London, Canada",
    ]);
    expect(labels("Old London, Ontario, Canada")).toStrictEqual([
      "Old London, Canada",
    ]);
  });

  it("reads a name that says where it is by its own words, whatever its address", () => {
    expect(
      addressed("Portland", "Portland, Maine, United States")
    ).toStrictEqual(["Portland, ME"]);
    expect(
      addressed("Portland, United States", "Portland, Maine, United States")
    ).toStrictEqual(["Portland, ME"]);
    expect(
      addressed("Portland, ME", "Portland, Oregon, United States")
    ).toStrictEqual(["Portland, ME"]);
    expect(
      addressed("Austin, TX", "San Francisco, California, United States")
    ).toStrictEqual(["Austin, TX"]);
    expect(
      addressed("New York", "New York City, New York, United States")
    ).toStrictEqual(["New York, NY"]);
    expect(
      addressed("New York", "Rochester, New York, United States")
    ).toStrictEqual(["New York, NY"]);
    expect(
      addressed("Rochester, New York", "Rochester, New York, United States")
    ).toStrictEqual(["Rochester, NY"]);
  });

  it("reads one name apart at each of its addresses", () => {
    expect(
      lastOf(
        onBoard(bare(["San Mateo"]), [
          {
            address: "San Mateo, California, United States",
            name: "San Mateo",
          },
        ])
      )
    ).toStrictEqual(["San Mateo, CA"]);
  });

  it("keeps what a name says when its address is elsewhere or only near a dwarfed namesake", () => {
    expect(
      addressed("San Mateo", "Rochester, New York, United States")
    ).toStrictEqual(["San Mateo, Philippines"]);
    expect(addressed("San Mateo", "Texas, United States")).toStrictEqual([
      "San Mateo, Philippines",
    ]);
    expect(addressed("London", "Toronto, Ontario, Canada")).toStrictEqual([
      "London, UK",
    ]);
    expect(
      addressed("New York", "San Francisco, California, United States")
    ).toStrictEqual(["New York, NY"]);
    expect(
      addressed("United States", "San Francisco, California, United States")
    ).toStrictEqual(["United States"]);
    expect(
      addressed("Waterloo, NY", "Waterloo, New York, United States")
    ).toStrictEqual(["Waterloo, NY"]);
  });

  it("reads a bare name as the place of that name the company names plainly elsewhere, however small", () => {
    expect(among(["Portland, ME"], ["Portland"])).toStrictEqual([
      ["Americas", "United States", "Maine", "Portland, ME"],
    ]);
    expect(among(["Portland, NY"], ["Portland Office"])).toStrictEqual([
      ["Americas", "United States", "New York", "Portland, NY"],
    ]);
  });

  it("reads a name as the place of that name in the country its board gives, however dwarfed", () => {
    expect(inCountry("Alexandria", "US")).toStrictEqual(["Alexandria, VA"]);
    expect(inCountry("Alexandria")).toStrictEqual(["Alexandria, Egypt"]);
  });

  it("reads nothing outside the country its board gives, and takes a town named like one abroad as a town there", () => {
    expect(inCountry("Bengaluru - Boston Tower", "IN")).toStrictEqual([
      "Bengaluru, India",
    ]);
    expect(inCountry("Boston Tower", "IN")).toStrictEqual(["India"]);
    expect(inCountry("El Salvador", "MX")).toStrictEqual(["Mexico"]);
    expect(
      lastOf(onBoard([{ address: "London", country: "CA", name: "HQ" }]))
    ).toStrictEqual(["London, Canada"]);
    expect(inCountry("Toronto, TX", "US")).toStrictEqual(["Toronto, TX"]);
    expect(inCountry("Europe", "DE")).toStrictEqual(["Europe"]);
    expect(inCountry("Berlin, DE", "DE")).toStrictEqual(["Berlin, Germany"]);
    expect(inCountry("Toronto, CA", "CA")).toStrictEqual(["Toronto, Canada"]);
    expect(inCountry("Rome, Italy", "GB")).toStrictEqual(["Rome, Italy"]);
    expect(
      onBoard([{ address: "", country: "IN", name: "India, Boston" }])
        .countrywide
    ).toBe(false);
  });

  it("reads a code as a part of the country named beside it, not as what it means elsewhere", () => {
    expect(labels("Amsterdam, NH, Netherlands")).toStrictEqual([
      "Amsterdam, Netherlands",
    ]);
    expect(labels("Perth, WA, Australia")).toStrictEqual(["Perth, Australia"]);
    expect(labels("Berlin, MA, Germany")).toStrictEqual(["Berlin, Germany"]);
    expect(labels("Berlin, LA, Germany")).toStrictEqual(["Berlin, Germany"]);
    expect(labels("Berlin, Boston, Germany")).toStrictEqual([
      "Berlin, Germany",
      "Boston, MA",
    ]);
    expect(labels("Toronto, NY, Canada, Germany")).toContain("New York");
    expect(labels("Texas, Canada")).toStrictEqual(["Texas", "Canada"]);
  });

  it("reads a town between its country and its state as that town, not as a larger namesake in another state", () => {
    expect(labels("USA Norwalk, NY")).toStrictEqual(["Norwalk, NY"]);
    expect(labels("United States Malta, NY")).toStrictEqual(["Malta, NY"]);
    expect(labels("Boston, USA Norwalk, NY")).toContain("Norwalk, NY");
    expect(labels("Berlin Norwalk, NY")).not.toContain("Norwalk, NY");
    expect(labels("USA, NY")).toStrictEqual(["New York"]);
  });

  it("reads a code two countries use as the country's before the Canadian province's", () => {
    expect(labels("Amsterdam, NL")).toStrictEqual(["Amsterdam, Netherlands"]);
    expect(labels("NL")).toStrictEqual(["Netherlands"]);
    expect(labels("Remote, AB")).toStrictEqual(["Alberta, Canada"]);
  });

  it("reads the codes of Australia's states where Australia is named, and only there", () => {
    expect(labels("AU - Prescribers - SA")).toStrictEqual([
      "South Australia, Australia",
    ]);
    expect(labels("Remote, WA")).toStrictEqual(["Washington"]);
  });

  it("reads Kochi as India's, not as the smaller city a Japanese prefecture is named after, unless Japan is named", () => {
    expect(labels("Kochi")).toStrictEqual(["Kochi, India"]);
    expect(labels("Kochi, Japan")).toStrictEqual(["Kochi, Japan"]);
  });

  it("reads San Jose as California's unless Costa Rica is named", () => {
    expect(labels("San Jose")).toStrictEqual(["San Jose, CA"]);
    expect(labels("San Jose, Costa Rica")).toStrictEqual([
      "San José, Costa Rica",
    ]);
  });

  it("reads no place in a word that is also an ordinary one", () => {
    expect(labels("Toronto - Park Centre")).toStrictEqual(["Toronto, Canada"]);
    expect(labels("Multiple U.S. Data Center Locations")).toStrictEqual([
      "United States",
    ]);
    expect(labels("PERM - N/A", "Midwest / Great Lakes")).toStrictEqual([]);
    expect(labels("Anywhere in the Continental US")).toStrictEqual([
      "United States",
    ]);
  });

  it("takes no second city from one name outside its address's country, though other countries it lists", () => {
    expect(
      addressed("Stratford, East London", "London, United Kingdom")
    ).toStrictEqual(["Stratford, UK"]);
    expect(
      addressed("United Kingdom, Germany", "London, United Kingdom")
    ).toStrictEqual(["United Kingdom", "Germany"]);
  });

  it("reads a list of three or more countries as countries, not towns in one another", () => {
    expect(labels("Mexico, Colombia, El Salvador, Argentina")).toStrictEqual([
      "Mexico",
      "Colombia",
      "El Salvador",
      "Argentina",
    ]);
  });

  it("reads past a street address", () => {
    expect(
      labels(
        "UK: Manchester (Landmark, 1 Oxford St)",
        "NZ: Auckland (96 Bay Rd)"
      )
    ).toStrictEqual(["Manchester, UK"]);
    expect(
      labels("Toronto - Boston Dr", "1 Oregon Plaza, Austin, TX")
    ).toStrictEqual(["Toronto, Canada", "Austin, TX"]);
    expect(
      labels("Toronto - 45 Church Street", "Toronto 624 Perth Ave")
    ).toStrictEqual(["Toronto, Canada"]);
  });

  it("drops what names no place", () => {
    expect(labels("Remote", "Anywhere", "Chariot HQ", "")).toStrictEqual([]);
  });
});

it("uses a shared state only for cities it contains", () => {
  expect(labels("Portland & Rochester, NY")).toEqual([
    "Portland, NY",
    "Rochester, NY",
  ]);
  expect(labels("London & San Francisco, CA")).toEqual([
    "London, UK",
    "San Francisco, CA",
  ]);
  expect(labels("Rochester (Portland), NY")).toEqual([
    "Rochester, NY",
    "Portland, NY",
  ]);
  expect(labels("San Francisco (Perth), CA")).toEqual(["San Francisco, CA"]);
});

it("keeps practice names and department codes out of geographic matches", () => {
  expect(
    addressed("London & Co Oral and Facial Surgery - Austin", "Austin, TX, USA")
  ).toEqual(["Austin, TX"]);
  expect(addressed("London Oral Surgery", "Austin, TX, USA")).toEqual([
    "Austin, TX",
  ]);
  expect(labels("1401-G-India: FF, 22B")).toEqual(["India"]);
  expect(labels("1415-G-LONDON RISK CONSULTING: FF, 22B, Bangalore")).toEqual([
    "Bengaluru, India",
  ]);
});
