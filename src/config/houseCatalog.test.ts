import { describe, it, expect } from 'vitest';

import {
  HOUSE_GRID,
  DAILY_DRINK,
  MILK_CONTAINERS,
  MAX_HOUSE_ITEMS,
  FIRE,
  HOUSE_ITEMS,
  getHouseItem,
  footprint,
  starterLayout,
  layoutProblem,
  milkContainers,
} from './houseCatalog';
import type { HouseEntry } from './houseCatalog';

import {
  HOUSE_GRID as SERVER_GRID,
  DAILY_DRINK as SERVER_DAILY_DRINK,
  MILK_CONTAINERS as SERVER_MILK_CONTAINERS,
  MAX_HOUSE_ITEMS as SERVER_MAX_HOUSE_ITEMS,
  FIRE as SERVER_FIRE,
  HOUSE_ITEMS as SERVER_HOUSE_ITEMS,
  getHouseItem as serverGetHouseItem,
  footprint as serverFootprint,
  starterLayout as serverStarterLayout,
  layoutProblem as serverLayoutProblem,
  milkContainers as serverMilkContainers,
} from '../../backend/src/config/houseCatalog.js';

/**
 * src/config/houseCatalog.ts is a hand-maintained mirror of the backend house
 * catalog. The client quotes prices and draws the floor from it, so drift means
 * a player is shown one price and charged another. Same contract as
 * schoolCatalog.test.ts.
 */

const entry = (uid: string, itemId: string, x: number, z: number, rot = 0): HouseEntry => ({
  uid,
  itemId,
  x,
  z,
  rot,
});

const fridge = entry('fridge', 'fridge', 0, 0);

describe('house catalog mirrors the server', () => {
  it('has the same floor, drink and item limit', () => {
    expect(HOUSE_GRID).toEqual(SERVER_GRID);
    expect(DAILY_DRINK).toBe(SERVER_DAILY_DRINK);
    expect(MAX_HOUSE_ITEMS).toBe(SERVER_MAX_HOUSE_ITEMS);
    expect(FIRE).toEqual(SERVER_FIRE);
  });

  it('sells the same things at the same prices and sizes', () => {
    expect(HOUSE_ITEMS).toEqual(SERVER_HOUSE_ITEMS);
  });

  it('has the same milk containers, biggest first', () => {
    expect(MILK_CONTAINERS).toEqual(SERVER_MILK_CONTAINERS);
  });

  it('starts every house with the same layout', () => {
    expect(starterLayout()).toEqual(serverStarterLayout());
  });

  it('looks up items the same way', () => {
    for (const { id } of SERVER_HOUSE_ITEMS) {
      expect(getHouseItem(id), id).toEqual(serverGetHouseItem(id));
    }
    for (const junk of ['nope', '', undefined, 42, null]) {
      expect(getHouseItem(junk), String(junk)).toEqual(serverGetHouseItem(junk));
    }
  });

  it('turns footprints the same way', () => {
    for (const item of SERVER_HOUSE_ITEMS) {
      for (const rot of [0, 1, 2, 3]) {
        expect(footprint(item, rot), `${item.id} rot ${rot}`).toEqual(serverFootprint(item, rot));
      }
    }
  });

  it('splits balances into the same containers', () => {
    for (const glasses of [0, 1, 37, 263]) {
      expect(milkContainers(glasses), `${glasses} glasses`).toEqual(serverMilkContainers(glasses));
    }
  });

  it('judges layouts the same way', () => {
    const samples: [string, HouseEntry[]][] = [
      ['a valid layout', [
        fridge,
        entry('bed1', 'bed', 2, 0),
        entry('rug1', 'rug', 4, 4),
        entry('table1', 'table', 5, 0, 1),
      ]],
      ['an overlap', [fridge, entry('plant1', 'plant', 0, 0)]],
      ['out of bounds', [fridge, entry('plant1', 'plant', 8, 0)]],
      ['a missing fridge', [entry('plant1', 'plant', 1, 1)]],
      // A rug is flat and a bed is solid, so they do not collide: furniture
      // standing on a rug is allowed.
      ['a rug under a bed', [fridge, entry('rug1', 'rug', 2, 0), entry('bed1', 'bed', 2, 0)]],
    ];
    for (const [label, layout] of samples) {
      expect(layoutProblem(layout), label).toEqual(serverLayoutProblem(layout));
    }
  });

  it('gives the expected answers on the samples', () => {
    expect(layoutProblem([fridge, entry('bed1', 'bed', 2, 0)])).toBeNull();
    expect(layoutProblem([fridge, entry('plant1', 'plant', 0, 0)])).toBe('overlap');
    expect(layoutProblem([fridge, entry('plant1', 'plant', 8, 0)])).toBe('outside the house');
    expect(layoutProblem([entry('plant1', 'plant', 1, 1)])).toBe('missing starter');
    expect(layoutProblem([fridge, entry('rug1', 'rug', 2, 0), entry('bed1', 'bed', 2, 0)])).toBeNull();
    expect(milkContainers(0)).toEqual([]);
    expect(milkContainers(37)).toEqual([
      { id: 'jug', count: 1 },
      { id: 'bottle', count: 2 },
      { id: 'glass', count: 2 },
    ]);
    expect(milkContainers(263)).toEqual([
      { id: 'churn', count: 2 },
      { id: 'jug', count: 2 },
      { id: 'bottle', count: 2 },
      { id: 'glass', count: 3 },
    ]);
  });
});
