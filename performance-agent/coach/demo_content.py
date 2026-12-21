"""The judge demo workspace: every record here is FICTIONAL, written for the demo and labelled as simulated wherever
it is shown. People, companies, products, prices, emails and "public sources" below do not exist.

`days` values are offsets from the day the demo is created, so the story always sits around "today".
The call analyses for these conversations are not written here: they are produced by the real analysis engine and
stored in demo_seed.json (see scripts/build_demo_seed.py)."""
from __future__ import annotations

EMPLOYEE = {"name": "Riley Carter", "role": "Account manager (sales and customer support)", "company": "Tallyfern"}

PRODUCT = {
    "name": "Tallyfern POS",
    "company": "Tallyfern",
    "description": "A cloud point-of-sale system for cafés, bakeries and specialty retailers with several sites: "
                   "tills, card payments, stock and reporting in one system.",
    "capabilities": [
        {"id": "P1", "name": "Multi-site reporting", "plan": "Plus",
         "text": "One dashboard for sales, refunds and stock across all locations, with an end-of-day "
                 "reconciliation report for each site."},
        {"id": "P2", "name": "Accounting sync", "plan": "Core and Plus",
         "text": "Daily sales and payment totals are posted automatically to Ledgerly and NorthBooks."},
        {"id": "P3", "name": "Online ordering link", "plan": "Plus",
         "text": "Orders from DashPlate arrive on the till without re-keying."},
        {"id": "P4", "name": "Offline mode", "plan": "Core and Plus",
         "text": "Tills keep taking card and cash payments for up to 24 hours without internet and sync "
                 "afterwards."},
        {"id": "P5", "name": "Stock tracking", "plan": "Core and Plus",
         "text": "Stock counts for each site, low-stock alerts and supplier order lists."},
        {"id": "P6", "name": "Open API and webhooks", "plan": "Plus",
         "text": "A REST API for products, stock and sales, and webhooks for sale and stock events."},
        {"id": "P7", "name": "Single sign-on", "plan": "Plus",
         "text": "SAML 2.0 single sign-on for staff accounts."},
        {"id": "P8", "name": "Pre-configured hardware", "plan": "Core and Plus",
         "text": "Card readers and receipt printers are shipped pre-configured. Standard delivery is 3 working "
                 "days. Faulty hardware is replaced within 2 working days under warranty."},
    ],
    "integrations": ["Ledgerly (accounting)", "NorthBooks (accounting)", "DashPlate (online ordering)",
                     "SAML 2.0 identity providers (single sign-on)", "REST API and webhooks for custom links"],
    "limitations": [
        {"id": "L1", "text": "No built-in loyalty or gift-card programme."},
        {"id": "L2", "text": "No kitchen display screen: kitchen tickets are printed only."},
        {"id": "L3", "text": "Offline mode lasts 24 hours. After that, card payments stop until the till syncs."},
        {"id": "L4", "text": "No ready-made connector for ERP systems. An ERP link has to be built on the API by the "
                             "customer or a partner."},
        {"id": "L5", "text": "One currency per account."},
    ],
    "pricing": ["Core: $59 per location per month.", "Plus: $89 per location per month.",
                "Card reader: $45 each, one-off.", "No setup fee.",
                "Paying for 12 months in advance: 10% off.",
                "Discount policy: no other discount without approval from the sales manager."],
    "benefits": [
        {"id": "B1", "text": "A four-site café group cut end-of-day reconciliation from about 45 minutes to about "
                             "10 minutes per site after moving to multi-site reporting.",
         "source": "Tallyfern customer case note, simulated"},
        {"id": "B2", "text": "A bakery chain stopped re-typing daily totals into its accounting system after "
                             "switching on accounting sync.",
         "source": "Tallyfern customer case note, simulated"},
    ],
    "use_cases": ["Café and bakery groups that close several tills every night",
                  "Retailers with outdoor or pop-up tills and unreliable internet",
                  "Groups that want one set of sales figures for all sites"],
}

CUSTOMERS = [
    {"key": "jordan lee", "name": "Jordan Lee", "role": "Operations Manager", "company": "Harbour & Vine Cafés",
     "email": "jordan.lee@harbourandvine.example", "department": "sales", "stage": "Proposal discussion booked",
     "summary": "Jordan runs operations for a group of six cafés and is comparing Tallyfern with QuickTill. The "
                "owner, Dana Vine, makes the final decision.",
     "persona": {
         "behavior": "Direct and focused on numbers. Opens up when asked about the end-of-day work or about what "
                     "Dana needs to see. When offered a discount before hearing why Tallyfern is worth more, treats "
                     "the discount as a starting point and asks for a bigger one.",
         "facts": [
             ("price", "QuickTill's 49 dollars does not include multi-site reporting (15 dollars more per location) "
                       "or accounting sync (10 dollars more per location). Like for like, QuickTill is 74 dollars a "
                       "location."),
             ("price", "Dana will approve up to about 550 dollars a month for the six sites if the time saving is "
                       "real."),
             ("value", "Each of the six café managers spends about 45 minutes every evening matching the till to "
                       "the card totals."),
             ("value", "The finance lead re-types the daily totals into Ledgerly by hand."),
             ("value", "Two more cafés open in the spring, which makes eight sites."),
             ("decision", "Dana Vine, the owner, decides, and wants the 12-month total cost on one page."),
             ("decision", "Jordan wants the decision made before the spring openings."),
             ("integration", "The accounts are kept in Ledgerly."),
         ],
         "objections": [
             ("price", "QuickTill is 49 dollars a location and you are 89. Why would I pay almost double?"),
             ("price", "Last time you offered 20 percent off. Can you do 25 if we sign this month?"),
             ("value", "QuickTill says they have reporting too. What is actually different about yours?"),
             ("decision", "I can't decide this without Dana seeing the numbers."),
             ("integration", "I still have nothing in writing about Ledgerly."),
         ],
         "openings": {
             "price": "Thanks for coming back to me. I'll be straight with you: I've looked at the numbers again "
                      "and you're still nearly double QuickTill. What can you do on price?",
             "default": "Thanks for making time. Dana joins us in a few minutes. Where do you want to start?"},
     }},
    {"key": "sarah miller", "name": "Sarah Miller", "role": "Owner", "company": "Miller's Bakehouse",
     "email": "sarah@millersbakehouse.example", "department": "service",
     "stage": "Open support case: delayed order TF-48213",
     "summary": "Sarah is an existing customer on the Core plan. She ordered two card readers for a new market "
                "stall. The order is late and she has contacted support three times.",
     "persona": {
         "behavior": "Polite but out of patience. Calms down when given a named owner, a date and a time. Pushes "
                     "back at once on words like 'soon' or 'someone'.",
         "facts": [
             ("service", "The market stall opens in four days and cannot take card payments without the readers."),
             ("service", "Sarah has contacted Tallyfern three times: one email and two calls."),
             ("service", "If there is no firm delivery date today, Sarah will rent card readers from another "
                         "company."),
             ("service", "Sarah was promised a call back after the first call and never got it."),
         ],
         "objections": [
             ("service", "'Soon' is what I heard last time. I need a date."),
             ("service", "Who exactly will contact me, and when?"),
             ("service", "What happens if they don't arrive before the stall opens?"),
         ],
         "openings": {
             "default": "It's Sarah Miller again, about order TF-48213. Do you have a delivery date for me yet?"},
     }},
    {"key": "alex morgan", "name": "Alex Morgan", "role": "IT and Systems Lead", "company": "Greenway Garden Centres",
     "email": "alex.morgan@greenwaygardens.example", "department": "sales",
     "stage": "Wants a tailored demo: date not yet proposed",
     "summary": "Alex leads IT for nine garden centres, has technical questions about offline payments, stock sync "
                "with the StockRoot ERP and single sign-on, and wants a demo built around those.",
     "persona": {
         "behavior": "Precise and technical. Accepts 'I don't know, I'll confirm by a set time' but not vague "
                     "reassurance. Loses interest in a generic product tour.",
         "facts": [
             ("technical", "The outdoor tills lose their connection for several hours on busy weekends."),
             ("technical", "Stock lives in an ERP called StockRoot and must stay the single source of truth."),
             ("technical", "There are about 140 staff accounts, all managed through one identity provider."),
             ("decision", "A part-time developer is available to build a stock link if the API is documented."),
             ("decision", "Alex wants the API documentation before agreeing a demo date."),
         ],
         "objections": [
             ("technical", "Is there a ready-made StockRoot connector, or would we have to build it?"),
             ("technical", "What exactly happens to card payments once a till has been offline for a day?"),
             ("decision", "I don't want the standard tour. Show me offline payments and the stock API."),
         ],
         "openings": {
             "default": "Thanks for joining. Before we look at anything, I want straight answers on offline mode "
                        "and the stock sync."},
     }},
]

# Five conversations: three calls and two meetings. Time stamps are part of the transcripts.
CONVERSATIONS = [
    {"id": "C-1A01", "customer": "Jordan Lee", "department": "sales", "kind": "call", "title": "Discovery call",
     "days": -12, "time": "10:30", "transcript": """\
[00:05] Riley: Hi Jordan, thanks for taking the call. I'm Riley from Tallyfern.
[00:11] Jordan: Hi Riley. We run six cafés and we're looking at replacing our tills. Two sites are on QuickTill, the other four are on old registers.
[00:24] Riley: Great, Tallyfern is perfect for cafés. We have multi-site reporting, stock tracking, online ordering, an open API, and a lot more.
[00:38] Jordan: Okay. The thing that hurts most is the end of the day. Each manager spends about 45 minutes matching the till to the card totals and typing it into our accounts.
[00:52] Riley: Right, we have reporting for that. It's all in the dashboard.
[01:01] Jordan: What does it cost? QuickTill is quoting us 49 dollars a location.
[01:09] Riley: We're 89 a location on the Plus plan. I know that sounds high, so I can take 15 percent off if you decide this month.
[01:21] Jordan: Hm. Why is it nearly double, though? What do I get for that?
[01:28] Riley: It's a more complete product. And like I said, I can do the 15 percent.
[01:36] Jordan: Does it connect to our accounting system? We use Ledgerly.
[01:42] Riley: Yes, it should. We have lots of integrations.
[01:48] Jordan: I'd need to see that in writing, and a 12-month cost for all six sites, before I take it to Dana, our owner.
[01:59] Riley: Sure, I'll send you the integration list and a 12-month cost breakdown tomorrow.
[02:07] Jordan: Fine. And I'll send you the QuickTill quote so you can compare like for like.
[02:14] Riley: Perfect. Thanks, Jordan. Talk soon."""},
    {"id": "C-1A02", "customer": "Jordan Lee", "department": "sales", "kind": "meeting",
     "title": "Video meeting: pricing follow-up", "days": -5, "time": "14:00", "transcript": """\
[00:04] Riley: Hi Jordan, good to see you again. How have things been since we spoke?
[00:10] Jordan: Busy. We open two more cafés in the spring, so I want this decided soon. I never got the cost breakdown, by the way.
[00:21] Riley: Sorry about that, it slipped. I'll get it to you. Can I ask what matters most to Dana in this decision?
[00:30] Jordan: Total cost over twelve months, and whether the reporting really saves the managers time.
[00:38] Riley: Understood. And how many people would use the reports?
[00:43] Jordan: Six managers, me, and our finance lead. But let's talk price. QuickTill is still 49 a location. You're 89.
[00:54] Riley: I hear you. If it helps, I could go to 20 percent off for a twelve-month commitment.
[01:03] Jordan: You keep lowering the price, but nobody has told me why Tallyfern is worth more than QuickTill in the first place.
[01:13] Riley: It's the multi-site reporting and the accounting sync, mainly. Those are included in Plus.
[01:21] Jordan: QuickTill says they have reporting too. Is yours different?
[01:27] Riley: Ours is more advanced. I can show you in a demo sometime.
[01:34] Jordan: Let's do a proper proposal discussion with Dana next week. I need the twelve-month numbers before then.
[01:43] Riley: Okay, that works. I'll send the numbers before the meeting.
[01:49] Jordan: Please do. I still owe you the QuickTill quote, I'll forward it today.
[01:56] Riley: Thanks, Jordan."""},
    {"id": "C-2B01", "customer": "Sarah Miller", "department": "service", "kind": "call",
     "title": "Support call: delayed order", "days": -6, "time": "09:15", "transcript": """\
[00:03] Riley: Tallyfern support, Riley speaking.
[00:06] Sarah: Hi, it's Sarah Miller from Miller's Bakehouse. I ordered two card readers nine days ago, order TF-48213. They were meant to arrive in three working days and I have nothing.
[00:19] Riley: Okay. Have you checked the tracking link in your confirmation email?
[00:24] Sarah: Yes. It has said "preparing to ship" for a week. I open a market stall in ten days and I need them for that.
[00:34] Riley: I see. Sometimes the warehouse is a bit behind. It should move soon.
[00:41] Sarah: Can you find out where they actually are?
[00:45] Riley: I'd have to ask the warehouse team. I'll check with them and call you back tomorrow.
[00:52] Sarah: Tomorrow, okay. What time?
[00:55] Riley: At some point during the day. Someone will be in touch.
[01:01] Sarah: Alright. Please do, I really need a date.
[01:05] Riley: No problem. Bye for now."""},
    {"id": "C-2B02", "customer": "Sarah Miller", "department": "service", "kind": "call",
     "title": "Support call: second call about the order", "days": -2, "time": "11:40", "transcript": """\
[00:03] Riley: Tallyfern support, this is Riley.
[00:06] Sarah: Riley, it's Sarah Miller again. Nobody called me back. This is the third time I've contacted you about order TF-48213.
[00:16] Riley: I'm sorry, Sarah. You were promised a call and didn't get one, and that's on us. Let me look at the order now.
[00:25] Sarah: Thank you. The stall opens in six days.
[00:29] Riley: I can see the readers were out of stock and the order was never released. New stock arrived yesterday.
[00:38] Sarah: So when will I get them?
[00:41] Riley: They should go out soon now that stock is in.
[00:46] Sarah: "Soon" is what I heard last week. I need a date. If I can't have them in time, I need to know today so I can rent readers somewhere else.
[00:57] Riley: I understand. I'll ask the warehouse to prioritise it.
[01:02] Sarah: And will you tell me what they say?
[01:05] Riley: Yes, you'll get an update.
[01:08] Sarah: From whom, and when?
[01:11] Riley: From the team, as soon as we know more.
[01:15] Sarah: Okay. I'll wait until tomorrow midday, then I'm renting elsewhere.
[01:21] Riley: Understood. Thanks for your patience, Sarah."""},
    {"id": "C-3C01", "customer": "Alex Morgan", "department": "sales", "kind": "meeting",
     "title": "Intro meeting: technical questions", "days": -3, "time": "15:30", "transcript": """\
[00:04] Riley: Hi Alex, thanks for joining. What would you like to get out of today?
[00:09] Alex: I want to know whether Tallyfern can work for nine garden centres. I have some technical questions before we book a demo.
[00:18] Riley: Sure, go ahead.
[00:20] Alex: First, our sites have patchy internet, especially the outdoor tills. What happens when the connection drops?
[00:29] Riley: We have an offline mode, so you'd be fine.
[00:33] Alex: For how long? And do card payments still work offline?
[00:38] Riley: I believe so. I'd have to double-check the details.
[00:43] Alex: Second, stock. Our stock lives in an ERP called StockRoot. Can Tallyfern sync with it?
[00:51] Riley: We have an open API, so it should integrate with pretty much anything.
[00:57] Alex: Is there a ready-made connector, or would we build it?
[01:02] Riley: I'm not sure. I can find out.
[01:06] Alex: Third, we need single sign-on for about 140 staff accounts.
[01:11] Riley: Yes, we support single sign-on on the Plus plan. So you'd want Plus across the nine sites.
[01:18] Alex: Good. For the demo, I don't want the standard tour. I want to see offline payments and the stock API with our kind of data.
[01:28] Riley: Makes sense. So: offline payments and the stock API, using garden-centre examples. Did I get that right?
[01:36] Alex: Exactly.
[01:38] Riley: Great. I'll send you the API documentation and propose some demo dates.
[01:44] Alex: Please send the docs first, I want my developer to read them before the demo.
[01:50] Riley: Will do."""},
]

EMAILS = [
    {"id": "E-J1", "customer": "jordan lee", "thread": "Tallyfern for Harbour & Vine", "days": -12,
     "from": "Riley Carter", "to": "Jordan Lee", "subject": "Thanks for today: Tallyfern brochure",
     "body": "Hi Jordan,\n\nThanks for the call today. Our brochure is attached. I will follow up with the cost "
             "breakdown.\n\nRiley"},
    {"id": "E-J2", "customer": "jordan lee", "thread": "Tallyfern for Harbour & Vine", "days": -9,
     "from": "Jordan Lee", "to": "Riley Carter", "subject": "Re: Thanks for today: Tallyfern brochure",
     "body": "Hi Riley,\n\nBrochure received, thank you. I still need two things before I can take this to Dana: "
             "the integration list (does it sync with Ledgerly?) and the 12-month cost for six sites.\n\nJordan"},
    {"id": "E-J3", "customer": "jordan lee", "thread": "Tallyfern for Harbour & Vine", "days": -5,
     "from": "Jordan Lee", "to": "Riley Carter", "subject": "QuickTill quote, as promised",
     "body": "Hi Riley,\n\nHere is the QuickTill quote: 49 dollars per location per month. Note that their "
             "multi-site reporting is an add-on at 15 dollars per location and accounting sync is another 10 "
             "dollars per location.\n\nThe proposal discussion with Dana is confirmed. Please send the "
             "twelve-month numbers before then so Dana can read them first.\n\nJordan"},
    {"id": "E-S1", "customer": "sarah miller", "thread": "Order TF-48213", "days": -15,
     "from": "Tallyfern Orders", "to": "Sarah Miller", "subject": "Order TF-48213 confirmed",
     "body": "Thank you for your order.\n\nOrder TF-48213: 2 x card reader.\nEstimated delivery: 3 working days.\n"
             "You can follow the order with the tracking link in this email."},
    {"id": "E-S2", "customer": "sarah miller", "thread": "Order TF-48213", "days": -8,
     "from": "Sarah Miller", "to": "Tallyfern Support", "subject": "Where is order TF-48213?",
     "body": "Hello,\n\nMy order TF-48213 was due last week and the tracking page still says 'preparing to "
             "ship'. Could someone tell me when the card readers will arrive? I need them for a new market stall "
             "that opens in under two weeks.\n\nSarah Miller\nMiller's Bakehouse"},
    {"id": "E-S3", "customer": "sarah miller", "thread": "Order TF-48213", "days": -8,
     "from": "Tallyfern Support", "to": "Sarah Miller", "subject": "Re: Where is order TF-48213? [Ticket 88214]",
     "body": "We have received your message and opened ticket 88214. A member of the team will reply as soon as "
             "possible."},
    {"id": "E-A1", "customer": "alex morgan", "thread": "Technical questions before a demo", "days": -4,
     "from": "Alex Morgan", "to": "Riley Carter", "subject": "Technical questions before a demo",
     "body": "Hi Riley,\n\nBefore we book a demo I need answers to these:\n1. How long does offline mode last, "
             "and do card payments work while offline?\n2. Is there a connector for the StockRoot ERP, or an API "
             "we can build on?\n3. Do you support single sign-on for about 140 staff accounts?\n4. Can we "
             "export all sales data?\n\nAlex Morgan\nGreenway Garden Centres"},
    {"id": "E-A2", "customer": "alex morgan", "thread": "Technical questions before a demo", "days": -3,
     "from": "Alex Morgan", "to": "Riley Carter", "subject": "Re: Technical questions before a demo",
     "body": "Hi Riley,\n\nThanks for today. Please send the API documentation so our developer can review it "
             "before we book the demo. Any morning next week would suit us.\n\nAlex"},
]

# The simulated calendar: past meetings (linked to the conversation recorded in them) and upcoming ones. Times are in
# UTC; "days" is relative to the day the demo copy is made. Labelled simulated wherever it is shown.
SIM = "Demo calendar entry (simulated). No real calendar is connected."
MEETINGS = [
    {"id": "M-P1", "customer": "jordan lee", "title": "Discovery call", "days": -12, "time": "10:30", "minutes": 30,
     "channel": "Phone", "with": ["Jordan Lee"], "call_id": "C-1A01",
     "agenda": "First call: Jordan's end-of-day reconciliation problem and how Tallyfern compares with QuickTill.",
     "source": SIM},
    {"id": "M-P2", "customer": "jordan lee", "title": "Pricing follow-up", "days": -5, "time": "14:00", "minutes": 30,
     "channel": "Video meeting", "with": ["Jordan Lee"], "call_id": "C-1A02",
     "agenda": "Jordan's questions on price, reporting and the Ledgerly sync.", "source": SIM},
    {"id": "M-P3", "customer": "alex morgan", "title": "Intro meeting: technical questions", "days": -3,
     "time": "15:30", "minutes": 45, "channel": "Video meeting", "with": ["Alex Morgan"], "call_id": "C-3C01",
     "agenda": "Offline payments, StockRoot ERP sync and single sign-on for nine garden centres.", "source": SIM},
    {"id": "M-0", "customer": "sarah miller", "title": "Delivery update call", "days": 0, "time": "16:00",
     "minutes": 20, "channel": "Phone", "with": ["Sarah Miller"],
     "agenda": "Give Sarah a dispatch date for order TF-48213 and agree a fallback before her market stall opens.",
     "source": SIM},
    {"id": "M-1", "customer": "jordan lee", "title": "Proposal discussion", "days": 2, "time": "10:00", "minutes": 45,
     "channel": "Video meeting", "with": ["Jordan Lee", "Dana Vine (owner, final decision)"],
     "agenda": "Twelve-month cost for six sites, comparison with QuickTill, and whether the reporting saves the "
               "café managers time.",
     "source": SIM},
    {"id": "M-2", "customer": "alex morgan", "title": "Tailored demo: offline payments and StockRoot", "days": 5,
     "time": "11:00", "minutes": 60, "channel": "Video meeting", "with": ["Alex Morgan"],
     "agenda": "Show offline card payments and the stock API with garden-centre examples, as Alex asked.",
     "source": SIM},
]

# "Public sources" for the demo companies. They are simulated: the .example addresses are reserved and never
# resolve to a real website.
SOURCES = {
    "jordan lee": [
        {"id": "S1", "kind": "Company website", "publisher": "Harbour & Vine Cafés", "days": -430,
         "title": "About us", "url": "https://harbourandvine.example/about",
         "text": "Harbour & Vine is a family-owned group of five neighbourhood cafés founded by Dana Vine in 2015. "
                 "We roast our own coffee and bake on site every morning. Every café is run by its own manager."},
        {"id": "S2", "kind": "Local business news", "publisher": "Quayside Business Journal", "days": -41,
         "title": "Harbour & Vine opens sixth café and plans two more for spring",
         "url": "https://quaysidejournal.example/business/harbour-and-vine-sixth-cafe",
         "text": "Harbour & Vine Cafés opened its sixth location on Quay Street this month and plans to open two "
                 "more sites next spring, owner Dana Vine said. \"Growing from six to eight cafés means we have to "
                 "get our back-office systems in order first,\" Vine said. The group employs about 70 people."},
        {"id": "S3", "kind": "Job advertisement", "publisher": "Harbour & Vine Cafés", "days": -19,
         "title": "Finance and Operations Analyst",
         "url": "https://harbourandvine.example/careers/finance-operations-analyst",
         "text": "You will own daily sales reconciliation across all cafés, which is currently done by hand by "
                 "each café manager, and prepare weekly reports for the owner. Experience with Ledgerly is an "
                 "advantage."},
        {"id": "S4", "kind": "Trade publication", "publisher": "Café Operator Weekly", "days": -95,
         "title": "Independent café groups feel the squeeze from rising costs",
         "url": "https://cafeoperatorweekly.example/analysis/rising-costs",
         "text": "Operators of small café groups say labour costs and card processing fees are their two "
                 "fastest-growing costs this year. Several groups told us they are consolidating suppliers and "
                 "systems to protect their margins."},
    ],
    "sarah miller": [
        {"id": "S1", "kind": "Company website", "publisher": "Miller's Bakehouse", "days": -200,
         "title": "Our story", "url": "https://millersbakehouse.example/our-story",
         "text": "Miller's Bakehouse is an independent bakery owned by Sarah Miller. We bake sourdough and pastries "
                 "every morning and sell from our shop on Mill Lane and at weekend markets."},
        {"id": "S2", "kind": "Local news", "publisher": "Riverside Market News", "days": -16,
         "title": "New traders join Riverside Market this month",
         "url": "https://riversidemarket.example/news/new-traders",
         "text": "Miller's Bakehouse will open a permanent stall at Riverside Market this month. Owner Sarah Miller "
                 "said the stall will take card payments only."},
    ],
    "alex morgan": [
        {"id": "S1", "kind": "Company website", "publisher": "Greenway Garden Centres", "days": -150,
         "title": "About Greenway", "url": "https://greenwaygardens.example/about",
         "text": "Greenway runs nine garden centres. Each centre has indoor tills and outdoor plant areas with "
                 "their own tills. Spring weekends are our busiest trading days of the year."},
        {"id": "S2", "kind": "Trade news", "publisher": "Garden Retail Today", "days": -180,
         "title": "Greenway moves stock management to StockRoot",
         "url": "https://gardenretailtoday.example/news/greenway-stockroot",
         "text": "Greenway Garden Centres has moved stock management for all nine centres to the StockRoot ERP. "
                 "\"StockRoot is now the single source of truth for our stock,\" said IT and systems lead Alex "
                 "Morgan."},
        {"id": "S3", "kind": "Job advertisement", "publisher": "Greenway Garden Centres", "days": -25,
         "title": "Integration Developer (part-time)",
         "url": "https://greenwaygardens.example/careers/integration-developer",
         "text": "You will build and maintain links between StockRoot and our other systems using their APIs."},
    ],
}


# A short sales call to try the analysis with, shown by `sample` and analysed by "Analyze a sample call". Fictional.
SAMPLE_CALL = """analyze sales
Employee: Alex Reed
Customer: Jamie Fox
Transcript:
[00:02] Alex: Hi Jamie, thanks for making time. Did you get a chance to look at the proposal?
[00:08] Jamie: I did. My main question is whether it fits our workflow. Our reps live in the CRM all day.
[00:16] Alex: Totally. And honestly, if you sign this week I can do 20 percent off.
[00:22] Jamie: That's nice, but it doesn't answer my question. Will my team have to switch screens?
[00:30] Alex: It's really easy to use. Most teams love it.
[00:35] Jamie: Okay. Who else uses it with a setup like ours?
[00:41] Alex: Lots of companies. I can send you some case studies.
[00:46] Jamie: Fine. Send them and I'll talk to my manager.
[00:50] Alex: Great, I'll send them over. Can we get this signed by Friday?"""
