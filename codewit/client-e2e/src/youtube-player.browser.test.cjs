const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const firefox = require('selenium-webdriver/firefox');

test('the YouTube player opens the correct watch page', { timeout: 120000 }, async () => {
  const browser = process.env.TEST_BROWSER;
  assert.ok(['chrome', 'firefox', 'safari'].includes(browser), 'Set TEST_BROWSER to chrome, firefox, or safari');

  const builder = new Builder().forBrowser(browser);
  if (browser === 'chrome') {
    builder.setChromeOptions(new chrome.Options().addArguments('--headless=new', '--no-sandbox', '--window-size=1280,900', '--lang=en-US'));
  } else if (browser === 'firefox') {
    builder.setFirefoxOptions(new firefox.Options().addArguments('-headless').setPreference('intl.accept_languages', 'en-US, en'));
  }

  const driver = await builder.build();
  try {
    await driver.manage().window().setRect({ width: 1280, height: 900 });
    await driver.get('http://127.0.0.1:4173/youtube-player.html');
    const originalWindow = await driver.getWindowHandle();
    const iframe = await driver.wait(until.elementLocated(By.css('iframe[title="Collecting Hats"]')), 15000);
    await driver.switchTo().frame(iframe);

    const watchButton = await driver.wait(
      until.elementLocated(By.css('a[aria-label="Watch on YouTube"]')),
      30000
    );
    await driver.wait(until.elementIsVisible(watchButton), 10000);
    await watchButton.click();
    await driver.wait(async () => (await driver.getAllWindowHandles()).length === 2, 15000);
    const popup = (await driver.getAllWindowHandles()).find((handle) => handle !== originalWindow);
    await driver.switchTo().window(popup);

    await driver.wait(until.titleContains('collecting hats'), 45000);
    const url = new URL(await driver.getCurrentUrl());
    assert.equal(url.hostname, 'www.youtube.com');
    assert.equal(url.pathname, '/watch');
    assert.equal(url.searchParams.get('v'), 'rEUK0E_ZZEI');

    await driver.switchTo().window(originalWindow);
    assert.ok(await driver.findElement(By.css('iframe[title="Collecting Hats"]')).isDisplayed());
  } finally {
    await driver.quit();
  }
});
