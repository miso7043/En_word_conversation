import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
const fixtures = [
  {
    "id": "dismiss_post.json",
    "title": "dismiss someone from one's post / dismiss someone from office",
    "position": 0,
    "date": null,
    "description": [],
    "conversations": [
      {
        "title": "표현 강조 검증",
        "description": [],
        "lines": [
          {
            "speaker": "B",
            "text": "The board decided to dismiss him from his post after the audit."
          },
          {
            "speaker": "B",
            "text": "She was dismissed from her post for covering up the incident."
          },
          {
            "speaker": "B",
            "text": "Because he refused to dismiss corrupt officials from office."
          },
          {
            "speaker": "B",
            "text": "After being dismissed from office, he disappeared from public life."
          }
        ]
      }
    ],
    "marks": [
      "dismiss him from his post",
      "dismissed from her post",
      "dismiss corrupt officials from office",
      "dismissed from office"
    ]
  },
  {
    "id": "words_for_blame_and_criticism.json",
    "title": "criticize A for B/blame A for B/accuse A of B/find fault with A/condemn A for B/denounce A as B/decry A/castigate A for B/censure A for B/verbally abuse A/scold A for B/blast A for B/rebuke A for B",
    "position": 0,
    "date": null,
    "description": [],
    "conversations": [
      {
        "title": "표현 강조 검증",
        "description": [],
        "lines": [
          {
            "speaker": "B",
            "text": "People keep criticizing him for changing the schedule without asking."
          },
          {
            "speaker": "B",
            "text": "Don’t blame me for the crash; I wasn’t even on duty."
          },
          {
            "speaker": "B",
            "text": "He verbally abused the referee after the match."
          },
          {
            "speaker": "B",
            "text": "She rebuked him sharply for being so disrespectful."
          }
        ]
      }
    ],
    "marks": [
      "criticizing him for changing the schedule without asking",
      "blame me for the crash",
      "verbally abused the referee after the match",
      "rebuked him sharply for being so disrespectful"
    ]
  }
];
try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/lessons',route=>route.fulfill({json:fixtures.map(({marks,...lesson})=>lesson)}));
 await page.route('**/api/auth/session',route=>route.fulfill({json:{enabled:false,user:null}}));
 await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:43879');
 for(const fixture of fixtures) {
  await page.locator('.desktop-lessons').getByRole('button',{name:fixture.title,exact:true}).click();
  for(let i=0;i<fixture.marks.length;i++) {
   const mark=page.locator(`#line-${i} mark`);
   await mark.waitFor();assert.equal(await mark.textContent(),fixture.marks[i]);
   assert.equal(await mark.evaluate(el=>getComputedStyle(el).color),'rgb(251, 191, 36)');
  }
  await page.getByRole('combobox',{name:'테마',exact:true}).selectOption('light');
  assert.equal(await page.locator('#line-0 mark').evaluate(el=>getComputedStyle(el).color),'rgb(146, 64, 14)');
  await page.getByRole('combobox',{name:'테마',exact:true}).selectOption('dark');
 }
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 if(process.env.SCREENSHOT_PATH) await page.screenshot({path:process.env.SCREENSHOT_PATH,fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('PASS: 두 자료 제목 fallback·someone/A/B·수동태·실제 mark 범위·밝은/어두운 색·모바일');
} finally {await browser.close();}
