import { Page, PageHeader } from "@/components/ui";

const BASE = "https://otlxsjejgpqekjnjiqay.supabase.co/functions/v1/api";

const TABLES: [string, string][] = [
  ["all", "Всё сразу: сезоны, пилоты, команды, календарь, результаты, зачёты, новости и пресс-релизы"],
  ["seasons", "Список сезонов: номер, название, статус, таблицы очков"],
  ["drivers", "Пилоты сезона: имя, номер, страна, команда, лицензия, Safety Rating и статистика за сезон"],
  ["teams", "Команды: цвета, логотип, машина, директор, состав, основная ливрея"],
  ["calendar", "Этапы: дата, трасса, формат, длительность, трансляция"],
  ["results", "Квалификация и гонка по каждому этапу"],
  ["standings", "Личный зачёт и Кубок конструкторов"],
  ["news", "Новости лиги"],
  ["press", "Пресс-релизы команд"],
];

const RESULT_FIELDS: [string, string][] = [
  ["driver_id, team_id", "Пилот и команда, за которую он ехал именно в этой гонке"],
  ["start_position, finish_position", "Стартовая и финишная позиция"],
  ["status", "finished, dnf, dns или dsq"],
  ["points", "Очки за гонку"],
  ["laps_completed, laps_down", "Пройдено кругов и отставание в кругах"],
  ["total_time_ms, best_lap_ms", "Общее время и лучший круг в миллисекундах"],
  ["fastest_lap", "Лучший круг гонки"],
  ["gap_to_leader_ms", "Отставание от победителя; null, если пилот сошёл или отстал на круг"],
  ["incidents", "Число инцидентов"],
  ["penalty_seconds, penalty_points, penalties", "Штрафы стюардов: секунды, очки и полный список с причинами"],
];

const code = "rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-sm text-white/80 overflow-x-auto";

export default function DevelopersPage() {
  return (
    <Page>
      <PageHeader title="API лиги" subtitle="Открытые данные IMF GT3 в формате JSON: для ботов, оверлеев трансляций, статистики и таблиц" />
      <div className="max-w-4xl space-y-10 text-white/75">
        <section className="space-y-3">
          <h2 className="text-xl font-black uppercase italic text-white">Адрес</h2>
          <p>Один адрес, только чтение, ключ не нужен. Сервер загружает из базы только запрошенный раздел, а для одного этапа или страницы — только эти этапы. Готовый ответ хранится минуту в общем кэше. ETag зависит только от данных: если отправить его в заголовке If-None-Match, пока данные не изменились, придёт пустой ответ 304.</p>
          <pre className={code}>GET {BASE}?table=all&amp;season=current</pre>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-white/5">
                <tr><td className="py-2 pr-4 font-mono text-white">table</td><td>Какой раздел нужен, по умолчанию all</td></tr>
                <tr><td className="py-2 pr-4 font-mono text-white">season</td><td>current (текущий, по умолчанию), номер сезона по порядку (1, 2, 3…) или его id</td></tr>
                <tr><td className="py-2 pr-4 font-mono text-white">round</td><td>Номер этапа, только для calendar и results: отдаёт один этап вместо всего сезона</td></tr>
                <tr><td className="py-2 pr-4 font-mono text-white">limit, offset</td><td>Пагинация любого раздела, кроме seasons. Для news и press limit от 1 до 100, по умолчанию 20. Для drivers, teams, calendar, results и standings limit от 1 до 500, без него приходит весь список. offset — сколько записей пропустить. В table=all эти параметры относятся только к news и press</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-black uppercase italic text-white">Разделы</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-white/5">
                {TABLES.map(([k, v]) => <tr key={k}><td className="py-2 pr-4 font-mono text-white">{k}</td><td>{v}</td></tr>)}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-black uppercase italic text-white">Ответ</h2>
          <p>Каждый раздел всегда массив, даже пустой, поэтому парсеру не нужно гадать о типе. Время указано в миллисекундах, даты в ISO 8601 по UTC. Пилоты, команды и этапы связаны через постоянные id.</p>
          <pre className={code}>{`{
  "ok": true,
  "meta": { "league": "IMF GT3", "api_version": "1.3", "generated_at": "…", "table": "all",
            "season": { "id": "…", "number": 1, "name": "…" },
            "pagination": { "news": { "limit": 20, "offset": 0, "total": 35, "has_more": true } } },
  "seasons":   [ … ],
  "drivers":   [ { "id", "name", "number", "team_id", "license", "safety_rating", "season_stats": { … } } ],
  "teams":     [ { "id", "name", "colors", "logo_url", "director": { "id", "name" }, "drivers": [ "id пилота", … ], "livery" } ],
  "calendar":  [ { "id", "round", "title", "starts_at", "track", "has_results" } ],
  "results":   [ { "event_id", "round", "qualifying": [ … ], "race": [ … ] } ],
  "standings": [ { "kind": "drivers", "rows": [ … ] }, { "kind": "constructors", "rows": [ … ] } ],
  "news":      [ … ],
  "press":     [ … ]
}`}</pre>
          <p>При ошибке приходит {"{ \"ok\": false, \"error\": { \"code\", \"message\" } }"} с кодом HTTP 400, 404 или 500.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-black uppercase italic text-white">Поля результата гонки</h2>
          <p>В квалификации отдельные поля: позиция, lap_ms и gap_to_pole_ms, а team_id — команда на момент заезда, а не текущая. Время круга и отставание не смешиваются. В гонках на выносливость вместо driver_id указан экипаж: crew_id, crew_name, car_number и список driver_ids.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-white/5">
                {RESULT_FIELDS.map(([k, v]) => <tr key={k}><td className="py-2 pr-4 font-mono text-white">{k}</td><td>{v}</td></tr>)}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-black uppercase italic text-white">Пример на Python</h2>
          <pre className={code}>{`import requests

r = requests.get("${BASE}",
                 params={"table": "standings", "season": "current"}, timeout=15)
r.raise_for_status()
data = r.json()

for row in data["standings"][0]["rows"][:10]:
    print(row["position"], row["driver_id"], row["points"])`}</pre>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-black uppercase italic text-white">Пример на JavaScript</h2>
          <pre className={code}>{`const res = await fetch("${BASE}?table=calendar");
const { calendar } = await res.json();
const next = calendar.find((e) => e.status === "scheduled");`}</pre>
        </section>
      </div>
    </Page>
  );
}
