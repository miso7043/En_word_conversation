ALTER TABLE news_articles ADD COLUMN kr_title text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE news_articles SET kr_title = CASE title
  WHEN 'The AI Resource Drain' THEN 'AI 자원 고갈'
  WHEN 'Behind China''s A.I. Anxieties, Fear of a Nuclear Checkmate' THEN '중국의 AI 불안 이면에 있는 핵전력 무력화의 공포'
  WHEN 'Scientists discover a key to staying mentally sharp in old age' THEN '과학자들이 노년에도 명석한 정신을 유지하는 열쇠를 발견했다'
  WHEN 'Millions of Canadians skipped the time change. How is life under permanent daylight time?' THEN '수백만 캐나다인이 시계 조정을 하지 않게 됐다. 연중 내내 일광절약시간을 적용하면 삶은 어떻게 달라질까?'
  WHEN 'Grand Theft Auto''s hot release fans the flames of love for this Sask. couple' THEN 'GTA 신작의 뜨거운 출시 열기, 사스카추완주 한 부부의 사랑에도 불을 지피다'
  ELSE CASE WHEN subtitle ~ '[가-힣]' THEN subtitle ELSE '' END
END;
--> statement-breakpoint
ALTER TABLE news_articles DROP COLUMN heading, DROP COLUMN subtitle;
