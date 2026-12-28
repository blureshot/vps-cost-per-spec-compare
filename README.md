# vps-cost-per-spec-compare

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/blureshot/vps-cost-per-spec-compare)

A calculator for comparing VPS and dedicated server plans on price per unit of what you actually need. Add any number of plans with their price, billing period, setup fee, vCPU, RAM, disk, disk type, traffic and location. The page works out for each plan:

- price per month, whatever the billing period
- price per vCPU, per GB of RAM, per 100 GB of disk and per TB of traffic
- cost of the first year (with the setup fee) and of each following year

and shows them in a table you can sort by any column, with the lowest value in each cost column highlighted.

**Open it:** https://blureshot.github.io/vps-cost-per-spec-compare/

One HTML page, plain JavaScript, no dependencies, no tracking, nothing sent to a server. All plans are kept in the page URL, so a link reproduces the whole comparison. The table can be downloaded as Markdown or CSV, and plans can be imported from CSV.

## Formulas

```
per month        = price / months in the billing period (1, 3, 6, 12, 24, 36)
per vCPU         = per month / vCPU
per GB RAM       = per month / RAM in GB
per 100 GB disk  = per month / disk in GB × 100
per TB traffic   = per month / traffic in TB per month   (empty for unmetered plans)
first year       = per month × 12 + setup fee
per year after   = per month × 12
```

Each per-unit figure divides the whole price by one resource. It tells you what one unit costs if that is the resource you care about most, so compare plans one column at a time. The table compares prices, not performance: vCPUs differ between hosts (dedicated cores or shared threads, CPU generation) and so do NVMe, SSD and HDD disks.

## CSV import

The first row must be a header. Recognized column names (case does not matter):

| Field | Header names |
|---|---|
| Plan name | `name`, `plan`, `product` |
| Price for the billing period | `price`, `cost` (required) |
| Billing period | `period`, `billing`, `term`: monthly, quarterly, semiannual, yearly, biennial, triennial |
| Setup fee | `setup`, `setup_fee` |
| vCPU | `vcpu`, `cpu`, `cores`, `threads` |
| RAM, GB | `ram`, `ram_gb`, `memory` |
| Disk, GB | `disk`, `disk_gb`, `storage` |
| Disk type | `disk_type`: NVMe, SSD, HDD |
| Traffic, TB per month | `traffic`, `traffic_tb`, `bandwidth`: empty or `unmetered` for no cap |
| Location | `location`, `region`, `datacenter`, `country` |

Comma, semicolon and tab separators are detected from the header. The CSV exported by the page can be imported back.

## Use it from code

`compare.js` has no DOM code and works in Node:

```js
const C = require("./compare.js");
const rows = C.computeAll([
  { name: "small", price: "10", period: "month", vcpu: "2", ram: "4", disk: "80" },
  { name: "large", price: "300", period: "year", setup: "20", vcpu: "8", ram: "32", disk: "500" }
]);
console.log(C.toMarkdown(C.sortRows(rows, "perGbRam", "asc"), "$"));
```

## Command line

Node 18 or newer, no dependencies. Install with Homebrew:

```sh
brew install blureshot/tap/vps-cost-per-spec-compare
vps-compare examples/plans.csv --currency $
vps-compare examples/plans.csv --sort perGbRam --format md
vps-compare plans.csv --format csv > priced.csv
```

Or run it from a clone:

```sh
git clone https://github.com/blureshot/vps-cost-per-spec-compare
cd vps-cost-per-spec-compare
node bin/vps-compare.js --help
```

`vps-compare --help` lists every option.

## Docker

Public image (`node:20-alpine`, runs as a non-root user):

```sh
docker run --rm ghcr.io/blureshot/vps-cost-per-spec-compare examples/plans.csv
docker run --rm -v "$PWD:/data:ro" ghcr.io/blureshot/vps-cost-per-spec-compare /data/plans.csv --format md
```

## Tests

```
node --test test/*.test.js
```

## Related

To compare dedicated servers across many countries by CPU, RAM, storage and price, see [Valebyte](https://valebyte.com/?utm_source=github&utm_campaign=vps-spec-compare).

## License

MIT
