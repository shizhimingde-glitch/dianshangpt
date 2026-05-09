import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";

@Entity("product_json_store")
export class ProductJsonStore {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: "nvarchar", length: "max" })
  json_data!: string;

  @Column({ type: "int", default: 0 })
  query_count!: number;

  @Column({ type: "datetime2", nullable: true })
  received_at!: Date;

  @Column({ type: "tinyint", nullable: true, default: 0 })
  status!: number;

  @Column({ type: "nvarchar", length: 50, nullable: true })
  ip_address!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  user_agent!: string;

  @Column({ type: "nvarchar", length: 100, nullable: true })
  request_id!: string;

  @Column({ type: "nvarchar", length: 50, nullable: true })
  data_source!: string;

  @Column({ type: "datetime2", nullable: true })
  created_at!: Date;

  @Column({ type: "nvarchar", length: 200, nullable: true })
  product_name!: string;
}
