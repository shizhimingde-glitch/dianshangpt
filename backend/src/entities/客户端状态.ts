import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("客户端状态")
export class 客户端状态 {
  @PrimaryColumn({ type: "nvarchar", length: 100 })
  id!: string;

  @Column({ type: "nvarchar", length: 200, nullable: true })
  hostname!: string;

  @Column({ type: "nvarchar", length: 100, nullable: true })
  ip!: string;

  @Column({ type: "nvarchar", length: 100, nullable: true })
  public_ip!: string;

  @Column({ type: "nvarchar", length: 50, nullable: true })
  version!: string;

  @Column({ type: "bit", default: false })
  is_main!: boolean;

  @Column({ type: "nvarchar", length: 50, default: "'offline'" })
  status!: string;

  @Column({ type: "int", default: 0 })
  port!: number;

  @Column({ type: "datetime", nullable: true })
  last_online!: Date;

  @CreateDateColumn({ type: "datetime" })
  created_at!: Date;

  @UpdateDateColumn({ type: "datetime" })
  updated_at!: Date;
}
