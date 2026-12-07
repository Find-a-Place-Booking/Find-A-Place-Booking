import { TrackedLink } from "@/components/TrackedLink";
import styles from "./StayCollectionLinks.module.css";
const primary = [["Buffalo National River","Buffalo National River"],["Luxury stays","Luxury stays"],["Unique stays","Unique stays"],["Group getaways","Sleeps 8+"],["Budget friendly","Budget Friendly"],["Cabins","Cabin"]] as const;
const secondary = [["Waterfront","Waterfront"],["Pet-friendly","Pet friendly"],["Hot tubs","Hot tub"],["RV stays","RV Site"],["ATV-friendly stays","ATV access"]] as const;
function Collection({item}: {item: readonly [string,string]}) {
  return <TrackedLink className={styles.link} href={`/stays?filter=${encodeURIComponent(item[1])}`} prefetch={false} eventName="collection_click" eventData={{collection:item[1],surface:"home_stay_types"}}><strong>{item[0]}</strong><span aria-hidden="true">↗</span></TrackedLink>;
}
export function StayCollectionLinks() { return <div className={styles.wrap}><div className={styles.grid}>{primary.map(item=><Collection key={item[1]} item={item}/>)}</div><details className={styles.more}><summary>See more stay types</summary><div className={styles.grid}>{secondary.map(item=><Collection key={item[1]} item={item}/>)}</div></details></div>; }
