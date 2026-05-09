import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  UpdateDateColumn,
} from "typeorm";

@Entity("系统配置")
export class 系统配置 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 100, unique: true })
  配置分组!: string;

  @Column({ type: "nvarchar", length: "max" })
  配置内容!: string;

  @UpdateDateColumn({ type: "datetime" })
  更新时间!: Date;
}
