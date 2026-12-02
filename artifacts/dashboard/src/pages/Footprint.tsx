import { Card } from "../components/ui";
import { FootprintView } from "../components/Footprint";

/** Our own footprint (owner 2026-12-02): taker buys and sells by price level, collected by the bot itself. */
export function Footprint() {
  return (
    <div className="space-y-4">
      <Card title="Footprint · BTC">
        <FootprintView />
      </Card>
      <Card title="Как читать">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Под каждой свечой — дельта: рыночные покупки минус рыночные продажи. Зелёная — давили покупатели, красная — продавцы.</li>
          <li>Точка на свече — уровень, где прошёл самый большой объём. Справа — профиль объёма за видимые свечи.</li>
          <li>В разбивке свечи: продажи слева, покупки справа. Большие продажи у минимума, а цена не идёт ниже — продажи поглощают.</li>
          <li>Данные собирает бот сам по сделкам Binance, Bybit, OKX, BingX и спота Binance с момента запуска сбора.</li>
        </ul>
      </Card>
    </div>
  );
}
