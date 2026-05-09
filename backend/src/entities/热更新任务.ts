import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("热更新任务")
export class 热更新任务 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 100 })
  target_client_id!: string;

  @Column({ type: "nvarchar", length: 50 })
  target_version!: string;

  @Column({ type: "nvarchar", length: 500 })
  download_url!: string;

  @Column({ type: "nvarchar", length: 200, nullable: true })
  package_hash!: string;

  @Column({ type: "nvarchar", length: 50, default: "'pending'" })
  status!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  result_message!: string;

  @Column({ type: "nvarchar", length: 100, nullable: true })
  sender_client_id!: string;

  @CreateDateColumn({ type: "datetime" })
  created_at!: Date;

  @UpdateDateColumn({ type: "datetime" })
  updated_at!: Date;
}
