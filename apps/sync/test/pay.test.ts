import { describe, expect, it } from "@effect/vitest";
import type { Place } from "@portfolio/core/places";
import { formatSalary, minimumUsd } from "@portfolio/core/salary";
import type { Salary } from "@portfolio/core/salary";
import { Schema } from "effect";

import type { Pay } from "../src/ats/connector.ts";
import { SOME_DOLLAR } from "../src/described-pay.ts";
import { postingPay, salaryOf } from "../src/pay.ts";

const shownAt = (
  pay: readonly Pay[],
  places: readonly Place[],
  ...currencies: readonly string[]
) => formatSalary(salaryOf(pay, { currencies, places }));

const shown = (pay: readonly Pay[], ...currencies: readonly string[]) =>
  shownAt(pay, [], ...currencies);

const labelled = (label: string, min: number, max: number): Pay => ({
  currency: "USD",
  kind: "yearly",
  label,
  max: max * 1000,
  min: min * 1000,
});

const NEW_YORK: Place = [
  "North America",
  "United States",
  "New York",
  "New York, NY",
];
const DENVER: Place = [
  "North America",
  "United States",
  "Colorado",
  "Denver, CO",
];
const UNITED_STATES: Place = ["North America", "United States"];
const FLORIDA = [...UNITED_STATES, "Florida"];
const TEXAS = [...UNITED_STATES, "Texas"];

const flat = (max: number, currency = "USD"): Salary => ({
  currency,
  kind: "yearly",
  max,
  min: max,
});

const Amount = Schema.Literals([
  0, 6000, 8300, 12_000, 30_000, 60_000, 93_000, 120_000, 124_400, 300_000,
  1_400_000,
]);

describe("salaryOf", () => {
  it.prop(
    "keeps a range within four times its bottom, and reads a wider one as it stands or as a range inside it that is not",
    {
      currency: Schema.Literals(["USD", "GBP", "VND"]),
      max: Amount,
      min: Amount,
    },
    ({ currency, max, min }) => {
      const bottom = Math.min(min, max);
      const top = Math.max(min, max);
      const salary = salaryOf([{ currency, kind: "yearly", max, min }], {
        currencies: [],
        places: [],
      });
      if (salary && top <= bottom * 4) {
        expect(salary).toStrictEqual({
          currency,
          kind: "yearly",
          max: top,
          min: bottom,
        });
      }
      if (salary) {
        expect(salary.min).toBeGreaterThanOrEqual(bottom);
        expect(salary.max).toBeLessThanOrEqual(top);
        expect(
          salary.max <= salary.min * 4 ||
            (salary.min === bottom && salary.max === top)
        ).toBe(true);
      }
    }
  );

  it("never promotes a ceiling into a minimum", () => {
    expect(shown([labelled("Base salary", 0, 200)])).toBe("Up to $200k");
  });

  it("reads a range with a digit lost from one end as the range nearer the pay most jobs offer", () => {
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 124_400, min: 8300 }])
    ).toBe("$83–124k");
    expect(
      shown([{ currency: "GBP", kind: "yearly", max: 1_400_000, min: 93_000 }])
    ).toBe("£93–140k");
  });

  it("reads a bottom with its thousands left off as thousands", () => {
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 210_000, min: 134 }])
    ).toBe("$134–210k");
    expect(
      shown([{ currency: "VND", kind: "yearly", max: 90_000, min: 70 }])
    ).toBe("VND 70–90k");
  });

  it("keeps a range wider than a mistyped digit explains when its bottom is a year's pay", () => {
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 1_000_000, min: 200_000 }])
    ).toBe("$200k–1M");
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 350_000, min: 35_000 }])
    ).toBe("$35–350k");
  });

  it("withholds an implausible range instead of inventing a fixed salary at its ceiling", () => {
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 100_000, min: 1200 }])
    ).toBe("");
    expect(
      shown([{ currency: "VND", kind: "yearly", max: 124_400, min: 8300 }])
    ).toBe("");
  });

  it("shows no pay below what a year of work pays anywhere, in dollars where it can tell", () => {
    expect(shown([flat(4999)])).toBe("");
    expect(shown([flat(5000)])).toBe("$5k");
    expect(shown([flat(100_000, "CLP")])).toBe("");
    expect(shown([flat(4999, "VND")])).toBe("");
    expect(shown([flat(5000, "VND")])).toBe("VND 5k");
  });

  it("shows a year's pay in India that would be too low elsewhere", () => {
    expect(shown([flat(300_000, "INR")])).toBe("₹300k");
    expect(shown([flat(200_000, "INR")])).toBe("");
  });

  it("shows no pay above what a year of work pays anyone", () => {
    expect(shown([flat(2_000_000)])).toBe("$2M");
    expect(shown([flat(2_000_001)])).toBe("");
    expect(shown([flat(200_000_000, "JPY")])).toBe("¥200M");
    expect(shown([flat(400_000_000, "JPY")])).toBe("");
  });

  it("keeps pay in a currency it cannot convert, however large", () => {
    expect(shown([flat(400_000_000, "VND")])).toBe("VND 400M");
  });

  it("shows the pay a board states in the money of a country the posting is in, from the lowest to the highest", () => {
    const pay = [flat(160_000), flat(90_000, "GBP"), flat(110_000, "GBP")];
    expect(shown(pay, "GBP")).toBe("£90–110k");
    expect(shown(pay, "EUR", "GBP")).toBe("£90–110k");
    expect(shown(pay, "GBP", "USD")).toBe("$160k");
  });

  it("shows the ranges that name a place the posting is in, and every range when none does", () => {
    const zones = [
      labelled("Zone 1 (San Francisco; New York, NY)", 180, 220),
      labelled("Zone 2 (Denver, CO)", 160, 190),
      labelled("US outside of New York and Denver", 140, 170),
    ];
    expect(shownAt(zones, [NEW_YORK], "USD")).toBe("$180–220k");
    expect(shownAt(zones, [DENVER], "USD")).toBe("$160–190k");
    expect(shownAt(zones, [DENVER, NEW_YORK], "USD")).toBe("$160–220k");
    expect(
      shownAt(
        [labelled("Zone A", 180, 220), labelled("Zone B", 140, 170)],
        [NEW_YORK]
      )
    ).toBe("$140–220k");
    expect(
      shownAt(
        [labelled("Seattle", 150, 180), labelled("US", 120, 160)],
        [UNITED_STATES]
      )
    ).toBe("$120–160k");
    expect(
      shownAt(
        [labelled("SF", 150, 180), labelled("All other US offices", 120, 160)],
        [UNITED_STATES]
      )
    ).toBe("$120–180k");
  });

  it.each([
    ["Malmö", "Malm", ["Europe", "Sweden", "", "Malmö"]],
    ["ADK (Complexe", "Complex", ["Africa", "Mali", "", "ADK (Complexe"]],
    ["St Petersburg", "St Paul", [...FLORIDA, "St. Petersburg, FL"]],
    ["Allen", "McAllen", [...TEXAS, "Allen, TX"]],
    ["Allen", "Allentown", [...TEXAS, "Allen, TX"]],
    ["TX, FL", "CO", [...TEXAS, "Allen, TX"]],
    ["NYC", "SF", NEW_YORK],
  ])(
    "takes the range for %j over the one for %j in %j",
    (here, other, place) => {
      const pay = [labelled(other, 80, 90), labelled(here, 50, 60)];
      expect(shownAt(pay, [place])).toBe("$50–60k");
    }
  );

  it("does not apply a regional base to markets quoting only target earnings", () => {
    const pay = postingPay(
      {
        pay: [
          labelled(
            "For New York City based hires: Estimated annual salary",
            200,
            250
          ),
          labelled(
            "For Colorado based hires: Estimated annual base salary",
            140,
            175
          ),
          labelled("Estimated variable compensation target", 60, 75),
        ],
      },
      "",
      "The salary range includes on-target incentive compensation."
    );
    expect(shownAt(pay, [NEW_YORK])).toBe("$200–250k OTE");
    expect(shownAt(pay, [DENVER])).toBe("$140–175k");
    expect(shownAt(pay, [NEW_YORK, DENVER])).toBe("$200–250k OTE");
    expect(shownAt(pay, [TEXAS])).toBe("");
  });
  it("shows base pay where a board also states what bonuses or equity bring it to", () => {
    const base = labelled("Base Salary", 130, 160);
    expect(
      shown([labelled("Total Compensation (base and equity)", 170, 210), base])
    ).toBe("$130–160k");
    expect(shown([base, labelled("On-target earnings", 200, 250)])).toBe(
      "$130–160k"
    );
  });

  it("says so when a year's pay is what meeting a target would bring", () => {
    expect(
      [
        [labelled("Total Targeted Cash", 200, 250)],
        [labelled("Annual OTE Salary", 200, 250)],
        [labelled("On-target earnings or base salary", 200, 250)],
        [labelled("Total compensation", 200, 250)],
      ].map((pay) => shown(pay))
    ).toStrictEqual([
      "$200–250k OTE",
      "$200–250k OTE",
      "$200–250k",
      "$200–250k",
    ]);
  });

  it("reads a year's pay too low for the country it is in as a month's", () => {
    expect(shown([flat(5000, "EUR")], "EUR")).toBe("€60k");
    expect(shown([flat(15_000, "EUR")], "EUR")).toBe("€15k");
    expect(shown([flat(8000)], "PHP")).toBe("$8k");
    expect(shown([flat(1000)], "USD")).toBe("");
  });

  it("reads a dollar sign alone as the dollar of the posting's country", () => {
    const pay = [flat(120_000, SOME_DOLLAR)];
    expect(shown(pay, "CAD")).toBe("CA$120k");
    expect(shown(pay, "EUR")).toBe("$120k");
  });

  it("reads a dollar sign alone in Mexico as pesos once it is too much to be dollars", () => {
    const pay = [flat(340_000, SOME_DOLLAR)];
    expect(shown(pay, "MXN")).toBe("MXN 340k");
    expect(shown(pay, "MXN", "USD")).toBe("$340k");
    expect(shown(pay, "EUR")).toBe("$340k");
    expect(shown([flat(249_999, SOME_DOLLAR)], "MXN")).toBe("$249k");
  });

  it("reads a million or more dollars as the money of the posting's own country", () => {
    const million = { ...flat(1_500_000), min: 1_000_000 };
    expect(shown([million], "INR")).toBe("₹1–1.5M");
    expect(shown([million], "INR", "USD")).toBe("$1–1.5M");
    expect(shown([million])).toBe("$1–1.5M");
    expect(shown([{ ...million, max: 999_000 }], "INR")).toBe("$999k–1M");
  });

  it("ranks a seven-figure Czech salary mislabelled as euros in koruna", () => {
    const pay = postingPay(
      { pay: [] },
      "Senior DevOps Engineer",
      "The base salary range for this position is 1 300 000 - 1 630 000 EUR."
    );
    const salary = salaryOf(pay, { currencies: ["CZK"], places: [] });
    expect(formatSalary(salary)).toBe("CZK 1.3–1.6M");
    expect(minimumUsd(salary)).toBe(minimumUsd(flat(1_300_000, "CZK")));
    expect(shown(pay, "CZK", "EUR")).toBe("€1.3–1.6M");
    expect(shown(pay, "CZK", "PLN")).toBe("€1.3–1.6M");
    expect(shown(pay)).toBe("€1.3–1.6M");
    expect(shown([flat(95_000, "EUR")], "CZK")).toBe("€95k");
  });

  it("shows no pay when what a board states in one currency is worth many times what it states in another", () => {
    expect(shown([flat(500_000), flat(100_000, "EUR")])).toBe("$500k");
    expect(shown([flat(800_000), flat(100_000, "EUR")])).toBe("");
    expect(shown([flat(100_000, "EUR"), flat(800_000)], "EUR")).toBe("");
    expect(shown([flat(1_400_000), flat(230_000_000, "COP")])).toBe("");
  });

  it("lets pay in one currency differ, and pay it cannot convert", () => {
    expect(shown([flat(140_000), flat(15_000)])).toBe("$140k");
    expect(shown([flat(160_000), flat(9_000_000_000, "VND")])).toBe("$160k");
    expect(shown([flat(140_000), flat(15_000), flat(100_000, "EUR")])).toBe(
      "$140k"
    );
  });

  it("shows the first currency a board states when none is the money of the posting's countries", () => {
    const pay = [flat(160_000), flat(90_000, "GBP")];
    expect(shown(pay)).toBe("$160k");
    expect(shown(pay, "CHF")).toBe("$160k");
    expect(shown([flat(2000), flat(90_000, "GBP")])).toBe("£90k");
  });
});

it("does not use a dollar target to relabel an equal euro salary", () => {
  const pay = postingPay(
    { pay: [{ ...labelled("", 120, 275), currency: "EUR" }] },
    "Sales",
    "US on-target earnings: $120,000-$275,000."
  );
  expect(shown(pay, "EUR")).toBe("€120–275k");
});

const driverPay = (description: string) =>
  postingPay({ pay: [] }, "Driver", description);

it("keeps the hiring range separate from future earnings and non-guaranteed rates", () => {
  expect(
    shown(
      driverPay(
        "Our current hiring range for this role: $176,000– $220,000 OTE annually.\nBroader geographic salary bands\nZone 2): $176,000 – $264,000"
      )
    )
  ).toBe("$176–220k OTE");
  expect(
    driverPay(
      "Supporting our customers.\n$16.00/hr Paid Weekly\nPart time role with hours: Monday"
    )[0]?.kind
  ).toBe("casual");
  expect(
    shown(
      driverPay(
        "Per-visit rates plus additional pay for charting can exceed $60 an hour."
      )
    )
  ).toBe("");
});

describe("postingPay", () => {
  it.each([
    [
      "USD",
      "SGD",
      200,
      400,
      "Salary: S$200,000 to S$400,000 annually",
      "SGD 200–400k",
    ],
    [
      "EUR",
      "GBP",
      96,
      102,
      "The base salary is £96,000 – £102,000.",
      "£96–102k",
    ],
    [
      "USD",
      "INR",
      400,
      600,
      "4L-6L fixed annual salary + 6 Lakhs of annual incentives",
      "₹400–600k",
    ],
    ["USD", "EUR", 18, 18, "Salary: 1500€/month", "€18k"],
  ] as const)(
    "uses the local currency in %s postings that repeat the same range in %s",
    (currency, local, low, high, description, expected) => {
      const band = { ...labelled("", low, high), currency };
      const pay = postingPay({ pay: [band] }, "", description);
      expect(shown(pay, local, local)).toBe(expected);
      expect(shown(pay, local, currency)).toBe(shown([band]));
      expect(shown(pay)).toBe(shown([band]));
    }
  );

  it("keeps the stated basis when correcting a currency and requires both endpoints", () => {
    const band = { ...labelled("OTE", 800, 900), currency: "MXV" };
    const pay = (range: string) =>
      postingPay({ pay: [band] }, "", `Compensation Range: ${range}`);
    expect(shown(pay("MXN 800,000 - MXN 900,000"), "MXN")).toBe(
      "MXN 800–900k OTE"
    );
    expect(shown(pay("MXN 800,000 - MXN 950,000"), "MXN")).toBe(
      "MXV 800–900k OTE"
    );
    expect(shown(pay("MXN 750,000 - MXN 900,000"), "MXN")).toBe(
      "MXV 800–900k OTE"
    );
    expect(shown(pay("$800,000 - $900,000"), "MXN")).toBe("MXV 800–900k OTE");
  });

  it("keeps both markets when the text repeats one range in another currency", () => {
    const band = labelled("USA", 120, 160);
    const canada = { ...labelled("Canada", 150, 190), currency: "CAD" };
    const pay = postingPay(
      { pay: [band, canada] },
      "",
      "Base salary: CA$120,000–CA$160,000"
    );
    expect(shown(pay, "USD")).toBe("$120–160k");
    expect(shown(pay, "CAD")).toBe("CA$150–190k");
  });

  it("keeps the city with a range labelled as total compensation", () => {
    const pay = driverPay(
      "New York: $190k–$220k total compensation\nDenver: $150k–$180k total compensation"
    );
    expect(shownAt(pay, [DENVER], "USD")).toBe("$150–180k total");
  });

  it.each([
    [
      "Base salary and uncapped commission for an expected OTE of $94,500 - $105,000.",
      "$94–105k OTE",
    ],
    [
      "Compensation Range: $190,000-$230,000.\nThe range represents total compensation, and may include incentive.",
      "$190–230k total",
    ],
    [
      "Pay transparency: $150,000 for base salary, depending on experience.",
      "$150k",
    ],
  ])("recognizes the basis of %s", (description, expected) => {
    expect(shown(driverPay(description))).toBe(expected);
  });

  it("carries a target earnings heading past the market name to the matching feed amounts", () => {
    const amount = labelled("United States", 65, 75);
    expect(
      shown(
        postingPay(
          { pay: [amount, amount] },
          "Installations Specialist",
          "For this role, the on-target earnings (base pay + commissions) are:\nUnited States\n$65,000—$75,000 USD"
        )
      )
    ).toBe("$65–75k OTE");
  });
  it.each([
    [
      "Compensation: $137,550 or $157,500 depending on experience.",
      "$137–157k",
    ],
    [
      "Total cash compensation for this position is $180,000-$225,000, inclusive of Base Salary of 50% and target Bonus or Commission of 50%.",
      "$90–112k",
    ],
  ])("reads the full base pay from %s", (description, expected) => {
    expect(shown(driverPay(description))).toBe(expected);
  });
  it("keeps a total cash label when the range is followed by equity", () => {
    expect(shown(driverPay("Total comp:$140K–$230K + 0.3%–0.8% equity"))).toBe(
      "$140–230k total"
    );
  });
  it("does not count commission estimates or total compensation as a base", () => {
    expect(
      shown(
        driverPay(
          "Compensation Range: This is a commission-only position. The average agent earns $75,000-200,000+ per year."
        )
      )
    ).toBe("");
    expect(
      shown(
        driverPay(
          "The estimated total compensation range for this position is $150,000 - $160,000 USD (base plus bonus)."
        )
      )
    ).toBe("$150–160k total");
    expect(
      shown(
        driverPay("The base salary range is $150,000 - $160,000, plus bonus.")
      )
    ).toBe("$150–160k");
  });
  it("takes an hour's pay for less than a year's work as a rate alone, wherever the posting says so", () => {
    const hourly: Pay = { ...flat(104_000), kind: "hourly" };
    const kindOf = (title: string, description = "", pay = hourly) =>
      postingPay({ pay: [pay] }, title, description)[0]?.kind;
    expect([
      kindOf("Nurse Practitioner - PRN"),
      kindOf("Seasonal Retail Associate"),
      kindOf("Therapist (1099)"),
      kindOf("Behavior Technician", "Job Type: Part-time"),
      kindOf("Showing Agent", "This is a 1099 position."),
      kindOf("Doula", "", { ...hourly, label: "Independent Contractor" }),
    ]).toStrictEqual(Array.from({ length: 6 }, () => "casual"));
    expect([
      kindOf("Machinist"),
      kindOf("Contracts Manager"),
      kindOf("Therapist, Full-time or Part-time"),
      kindOf("Nurse", "Employment type: part-time or full-time"),
      kindOf("Recruiter (Contract)", "", flat(104_000)),
    ]).toStrictEqual(["hourly", "hourly", "hourly", "hourly", "yearly"]);
  });
});

it.each([
  [
    "Annual OTE: $440,000–$500,000 (base salary + target commissions), plus RSUs.",
    "$440–500k OTE",
  ],
  [
    "Pay range: $420,800 - $476,000\n* Range is indicative of On Target Earnings (OTE) and includes both base pay and commission.",
    "$420–476k OTE",
  ],
  ["£360k+ total compensation, split between cash and equity.", "£360k total"],
  [
    "Total compensation for this role of £360k+ (choose your cash and equity split)",
    "£360k total",
  ],
  [
    "The total compensation range in Palo Alto is roughly $450k to $725k USD, comprised of both base salary and equity.",
    "$450–725k total",
  ],
  ["Compensation\nTC: $400k-$1m+", "$400k–1M total"],
  [
    "Total compensation for this role is market competitive, including a target base annual salary range of $100,000-$150,000, plus bonus.",
    "$100–150k",
  ],
  [
    "High income potential with total earnings ranging from $450,000 - $950,000 annually",
    "$450–950k total",
  ],
  [
    "Total Cash Compensation Range $300,000 - $480,000 per year (Total Cash Compensation is composed of a base salary and a target bonus.)",
    "$300–480k total",
  ],
  [
    "Salary range: $150,000 Base + 10% Commission (annual quota: $1.2-1.8M new business ARR)",
    "$150k",
  ],
  ["Annual salary budget: SGD 145,000", "SGD 145k"],
  ["Annual Salary Range: $999.00-$999,999.00", ""],
])("preserves the meaning of %s", (description, expected) => {
  expect(shown(driverPay(description))).toBe(expected);
});

it("corrects a monthly field only when the stated annual endpoints agree", () => {
  const pay = [{ ...flat(408_000, "EUR"), min: 360_000 }];
  const corrected = postingPay(
    { pay },
    "Support",
    "Rémunération : Entre 30K€ et 34K€ brut annuel"
  );
  expect(shown(corrected)).toBe("€30–34k");
  expect(
    postingPay(
      { pay },
      "Support",
      "Rémunération : Entre 30K€ et 44K€ brut annuel"
    )
  ).toStrictEqual(pay);
});

it.each([
  ["On-target earnings (base pay + commissions)", "", "$110–140k OTE"],
  ["On-Target Earnings range (Base Salary + Variable)", "", "$110–140k OTE"],
  [
    "Total compensation pay range",
    "The range below reflects the total on-target earnings (including base salary and performance-based bonus potential).",
    "$110–140k OTE",
  ],
  [
    "Total compensation pay range",
    "The range below reflects base salary.",
    "$110–140k",
  ],
  [
    "",
    "The anticipated total compensation for this role is $110,000–$140,000.",
    "$110–140k total",
  ],
  [
    "",
    "Total compensation of $110,000–$140,000 including equity.",
    "$110–140k total",
  ],
  [
    "",
    "Total compensation is $110,000–$140,000 per year. This includes equity.",
    "$110–140k total",
  ],
  [
    "",
    "Estimated annual salary is between $110,000 - $140,000. The estimated annual salary range includes the on-target incentive compensation.",
    "$110–140k OTE",
  ],
  [
    "Estimated annual salary (base/variable)",
    "The salary range includes on-target incentive compensation.",
    "$110–140k OTE",
  ],
  [
    "Annual salary",
    "The salary range includes on-target incentive compensation.",
    "$110–140k OTE",
  ],
  [
    "Base salary",
    "Eligible for incentive compensation under the sales plan.",
    "$110–140k",
  ],
  ["", "Total Compensation Range: $110,000–$140,000", "$110–140k"],
])(
  "keeps the stated pay basis for %j with %j",
  (label, description, expected) => {
    const pay = label ? [labelled(label, 110, 140)] : [];
    expect(shown(postingPay({ pay }, "", description))).toBe(expected);
  }
);
