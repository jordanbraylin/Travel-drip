import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {supportsOpenPlaces,openPlaceQuery} from '../server/api/_open-places.js';
const context=vm.createContext({});vm.runInContext(fs.readFileSync('discovery-studio.js','utf8'),context);
const data={restaurants:[{title:'Bistro',sourceUrl:'r'}],markets:[{title:'Market',sourceUrl:'m'}],excursions:[{title:'Museum',category:'Culture & history',sourceUrl:'c'},{title:'Beach',category:'Nature & outdoors',sourceUrl:'b'},{title:'Old Quarter',category:'Neighborhoods',sourceUrl:'n'}],placeListings:[{title:'Bistro duplicate',category:'food',sourceUrl:'r'},{title:'Local market',category:'markets',sourceUrl:'m2'},{title:'Coastal place',category:'beaches',sourceUrl:'b2'},{title:'Attraction',category:'attractions',sourceUrl:'a'}]};
const names=theme=>Array.from(context.discoveryThemeItems(data,theme),x=>x.title);
assert.deepEqual(names('food'),['Bistro','Market','Local market']);assert.deepEqual(names('outdoor'),['Beach','Coastal place']);assert.deepEqual(names('hidden'),['Museum','Old Quarter','Attraction']);assert.ok(names('activities').includes('Attraction'));
for(const category of ['food','markets','beaches','outdoor','attractions','hidden'])assert.equal(supportsOpenPlaces(category),true);
const social=fs.readFileSync('adventure-social.js','utf8');assert.ok(social.includes('loadDestinationDiscovery(destination,category)'));assert.ok(!social.includes('loadDestinationDiscovery(destination);renderExplore(category)'));
console.log('Discovery themes passed: category-specific results, deduplication, public-source support and card search wiring.');

assert.equal(openPlaceQuery('markets',{countrycode:'PT'}),'mercado');assert.equal(openPlaceQuery('beaches',{countrycode:'PT'}),'praia');assert.equal(openPlaceQuery('markets',{}),'market');
