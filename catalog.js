// The shop's items, prices and bundles. KEEP IDENTICAL to server/catalog.json (the server checks every purchase against its copy).
export const CATALOG = {
  "currency": "Shiny Pebbles",
  "dailyAmount": 10,
  "dailyCooldownHours": 24,
  "items": [
    {
      "id": "party_hat",
      "name": "Party Hat",
      "slot": "hat",
      "price": 10
    },
    {
      "id": "top_hat",
      "name": "Top Hat",
      "slot": "hat",
      "price": 40
    },
    {
      "id": "beanie",
      "name": "Beanie",
      "slot": "hat",
      "price": 10
    },
    {
      "id": "halo",
      "name": "Halo",
      "slot": "halo",
      "price": 50
    },
    {
      "id": "cowboy_hat",
      "name": "Cowboy Hat",
      "slot": "hat",
      "price": 30
    },
    {
      "id": "bucket_hat",
      "name": "Bucket Hat",
      "slot": "hat",
      "price": 15
    },
    {
      "id": "wizard_hat",
      "name": "Wizard Hat",
      "slot": "hat",
      "price": 40
    },
    {
      "id": "crown",
      "name": "Crown",
      "slot": "hat",
      "price": 80
    },
    {
      "id": "baseball_cap",
      "name": "Baseball Cap",
      "slot": "hat",
      "price": 10
    },
    {
      "id": "santa_hat",
      "name": "Santa Hat",
      "slot": "hat",
      "price": 30
    },
    {
      "id": "chef_hat",
      "name": "Chef Hat",
      "slot": "hat",
      "price": 30
    },
    {
      "id": "pirate_hat",
      "name": "Pirate Hat",
      "slot": "hat",
      "price": 45
    },
    {
      "id": "viking_helmet",
      "name": "Viking Helmet",
      "slot": "hat",
      "price": 50
    },
    {
      "id": "headphones",
      "name": "Headphones",
      "slot": "ears",
      "price": 25
    },
    {
      "id": "sunglasses",
      "name": "Sunglasses",
      "slot": "face",
      "price": 15
    },
    {
      "id": "bow",
      "name": "Bow",
      "slot": "side",
      "price": 15
    },
    {
      "id": "flower",
      "name": "Flower",
      "slot": "side",
      "price": 15
    },
    {
      "id": "duck_floatie",
      "name": "Duck Floatie",
      "slot": "body",
      "price": 25
    },
    {
      "id": "antenna",
      "name": "Antenna",
      "slot": "hat",
      "price": 20
    },
    {
      "id": "headband",
      "name": "Headband",
      "slot": "band",
      "price": 10
    }
  ],
  "bundles": [
    {
      "id": "starter",
      "name": "Starter Pack",
      "items": [
        "party_hat",
        "beanie",
        "sunglasses"
      ],
      "price": 28
    },
    {
      "id": "royal",
      "name": "Royal Set",
      "items": [
        "crown",
        "halo",
        "bow"
      ],
      "price": 115
    },
    {
      "id": "adventurer",
      "name": "Adventurer",
      "items": [
        "pirate_hat",
        "viking_helmet",
        "cowboy_hat",
        "bucket_hat"
      ],
      "price": 110
    },
    {
      "id": "magic",
      "name": "Magic Show",
      "items": [
        "top_hat",
        "wizard_hat",
        "flower",
        "antenna"
      ],
      "price": 90
    },
    {
      "id": "chill",
      "name": "Chill Pack",
      "items": [
        "headphones",
        "duck_floatie",
        "baseball_cap",
        "headband"
      ],
      "price": 55
    }
  ]
};
