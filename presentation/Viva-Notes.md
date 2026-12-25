# Meridian ATS | Roman Urdu viva notes

## 01  Project team

Assalam o Alaikum. Humari team mein Asad Ali, Salman Irfan, Saif Ullah aur Sameer Khalid hain. Aaj hum Meridian ka recruitment workflow explain karenge.

## 02  Meridian | Agentic ATS

Sochiye ek role ke liye 300 resumes hain. Recruiter ko shortlist ke saath har score ki wajah bhi chahiye. Meridian search, ranking aur source evidence ko jorta hai. Final action insaan approve karta hai.

Source — Python release candidate 0.1.0   /   Synthetic demonstration

## 03  What does the recruiter actually do?

Demo mein Backend Engineer ka role use hua. Recruiter pehle required skills verify karta hai, phir is job ke liye specific files select karta hai. File ka original naam screen par rehta hai magar rank banane ke liye use nahi hota.

Source — static/js/pages/dashboard.js   /   Demo screen 07

## 04  How a resume reaches the shortlist

Job aur resume do alag inputs hain. Pehle file process hoti hai. Ranking start hone par selected resumes ko do searches se order karte hain. RRF dono lists combine karta hai. Top 50 ka detailed score banta hai aur critic evidence verify karta hai.

Source — app.py   /   tasks.py   /   workflow.py   /   engine.py

## 05  One local app handles requests and background work

Browser FastAPI ko request bhejta hai. API 202 Accepted aur run ID deti hai. Worker PostgreSQL se pending kaam uthata hai. Browser status poll karta hai. Chroma temporary vector search ke liye hai. Permanent records PostgreSQL mein hain.

Source — start.py   /   app.py   /   store.py   /   tasks.py

## 06  Every extracted match needs a source

PDF mein page aur bounding box milte hain. Scan mein text bahut kam ho to OCR image par chalta hai. DOCX mein page stable nahi hota is liye paragraph reference hai. Confidence transcription quality ka signal hai, employment verification ka nahi.

Source — engine.py   /   parse(), ingest()   /   Demo screen 08

## 07  Six agents follow a fixed LangGraph workflow

Yahan agent ka matlab ek defined responsibility wala graph node hai. Chhay separate LLMs nahi hain. Extractor suggestions deta hai aur recruiter ki reviewed criteria scoring mein use hoti hain. Har completed stage save hota hai, is liye retry par pehle ka kaam repeat nahi karna parta.

Source — workflow.py   /   TOOLS, execute()   /   tasks.py

## 08  Two searches contribute to one shortlist

BM25 terms ki frequency aur rarity use karta hai. Dense encoder job aur resume features ko vectors mein badalta hai. RRF raw scores ki jagah list positions use karta hai. Example mein B ka dono searches mein acha rank hai is liye woh A se upar aata hai.

Source — engine.py   /   bm25(), dense(), fuse()   /   Illustrative ranks

## 09  How the final score is calculated

Yeh sirf arithmetic example hai. Har component ko zero se one ke darmiyan score milta hai. Weight se multiply karke points add karte hain. Agar experience manga hi nahi gaya to uska weight baqi active criteria mein proportionally divide hota hai.

Source — engine.py   /   score(), rerank()   /   Illustrative values

## 10  What can a recruiter verify?

Score ka matlab hiring chance nahi hai. Reviewer matched source dekh sakta hai. Missing skill ka matlab sirf yeh hai ke system ko proof nahi mila. Semantic input lines model ka input batati hain, exact causal reason nahi.

Source — static/js/pages/runs.js   /   app.py report()   /   Demo screen 10

## 11  Which models actually ran?

PDF mein BGE aur GPT examples thay. Is build mein local MiniLM models hain. API model ka version, task, measured latency aur cost deti hai. Agar reranker file missing ho to embedding similarity use hoti hai. Koi GPT judge ya runtime model switcher nahi hai.

Source — GET /api/v1/models   /   engine.py   /   benchmark/results.json

## 12  A ranking cannot approve a hiring action

Recruiter shortlist, rejection ya offer propose karta hai. Reviewer ya administrator reason ke saath approve ya decline karta hai. System applicant ko automatic email nahi bhejta. Administrator dono roles kar sakta hai, is liye two-person separation guaranteed nahi.

Source — app.py   /   propose(), review()   /   Demo screen 15

## 13  How does Meridian compare with simpler options?

Manual review context ke liye useful hai. BM25 fast aur predictable hai. Dense search paraphrase pakar sakta hai. LLM-only approach mein har resume ke liye model call aur output verification chahiye. Meridian ka benefit staged evidence aur control hai. Yeh comparison design ka hai, performance claim nahi.

Source — Design comparison   /   Only BM25, dense, hybrid and rerank were benchmarked

## 14  All four methods tied on the synthetic benchmark

50 files mein five scans thay. Skill extraction ka macro F1 one tha, magar ye template skills ka result hai. BM25 pehle hi maximum par tha. Is liye 10 percent uplift prove nahi hua. p equals one ka matlab yeh nahi ke methods har dataset par equal honge.

Source — benchmark/results.json   /   Five synthetic queries   /   Template-derived labels

## 15  What would make the evaluation stronger?

Agla experiment real job descriptions aur similar magar less relevant resumes par hona chahiye. Do independent log relevance grades dein. Format aur demographic performance alag cheezen hain. Test role names aur sensitive text filtering real fairness ki guarantee nahi dete.

Source — evaluate.py   /   benchmark/pool.csv   /   REPORT.md

## 16  What the project demonstrates

Viva mein end par teen baatein yaad rakhein. Hybrid retrieval useful candidates search karti hai, reranker limited set score karta hai aur reviewer source evidence check karta hai. System ka working workflow verified hai. Better ranking prove karne ke liye independent evaluation abhi baqi hai.

Source — test_ats.py   /   smoke.mjs   /   TEST_RESULTS.md
